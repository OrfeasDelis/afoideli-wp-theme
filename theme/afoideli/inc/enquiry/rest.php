<?php
/**
 * The enquiry's two REST routes, the theme's own (SPEC 6.1):
 *   - GET  afoideli/v1/enquiry/token: a fresh token that dates the form, {"token": "…"}; the form's script asks for it
 *     when the visitor first touches the form, since a page may come from a cache;
 *   - POST afoideli/v1/enquiry: the form's data, as application/x-www-form-urlencoded, every field in the form's order;
 *     the answer is the site's result (lib/mail/result.ts) as JSON, inc/enquiry/handler.php.
 * Both are public (permission_callback open): the checks are the enquiry's own, and every byte is taken as hostile.
 * Before the handler reads a field: the body's size (256 KB at most, the Node site's limit for its action, refused early
 * at rest_api_init too, which saves WordPress's REST server a second read but not PHP's own), the content
 * type, that the request comes from the site's own pages (its Origin, and Sec-Fetch-Site where the browser sends it),
 * and that its address names no parameter the form never sends. A refusal says only that the request was refused. A
 * WordPress nonce would protect nothing here: every visitor who is not logged in shares one, so none is used.
 * Answers are never cached (Cache-Control: no-store).
 *
 * @package afoideli
 */

defined( 'ABSPATH' ) || exit;

/** The routes' namespace. */
const AFOIDELI_ENQUIRY_NAMESPACE = 'afoideli/v1';

/** The largest body the send route reads, in bytes (next.config.ts, serverActions.bodySizeLimit). */
const AFOIDELI_ENQUIRY_MAX_BODY = 262144;

/**
 * Refuses a send whose body is larger than the route reads, or whose size is not stated, at rest_api_init: before
 * WordPress's REST server reads the body again into its request and dispatches it. That saves little: PHP has already
 * read the whole body (and parsed a urlencoded one into $_POST), up to its post_max_size, before any WordPress code
 * runs, so the web server's own limit is what keeps a large body out. The route and the method are read as WordPress's
 * REST server reads them: the route without regard to case, the method from ?_method= or X-HTTP-Method-Override when
 * either is given. The route's own callback checks the size again.
 */
function afoideli_enquiry_early_size() {
	if ( ! defined( 'REST_REQUEST' ) || ! REST_REQUEST || ! isset( $GLOBALS['wp']->query_vars['rest_route'] ) ) {
		return;
	}
	$route = untrailingslashit( (string) $GLOBALS['wp']->query_vars['rest_route'] );
	if ( 1 !== preg_match( '@^/' . preg_quote( AFOIDELI_ENQUIRY_NAMESPACE, '@' ) . '/enquiry$@i', $route ) ) {
		return;
	}
	// phpcs:disable WordPress.Security.NonceVerification.Recommended, WordPress.Security.ValidatedSanitizedInput -- compared, never printed.
	$method = afoideli_request_method();
	if ( isset( $_GET['_method'] ) ) {
		$method = strtoupper( (string) $_GET['_method'] );
	} elseif ( isset( $_SERVER['HTTP_X_HTTP_METHOD_OVERRIDE'] ) ) {
		$method = strtoupper( (string) $_SERVER['HTTP_X_HTTP_METHOD_OVERRIDE'] );
	}
	$length = isset( $_SERVER['CONTENT_LENGTH'] ) ? (string) $_SERVER['CONTENT_LENGTH'] : '';
	// phpcs:enable WordPress.Security.NonceVerification.Recommended, WordPress.Security.ValidatedSanitizedInput
	if ( 'POST' !== $method ) {
		return;
	}
	if ( 1 !== preg_match( '/^[0-9]{1,9}\z/', $length ) || (int) $length > AFOIDELI_ENQUIRY_MAX_BODY ) {
		// Written here, not with wp_send_json(), which WordPress reserves for answers outside the REST API.
		status_header( 413 );
		header( 'Content-Type: application/json; charset=utf-8' );
		header( 'Cache-Control: no-store' );
		header( 'X-Robots-Tag: noindex' );
		echo wp_json_encode( array( 'outcome' => 'refused' ) ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- JSON of a fixed value.
		exit;
	}
}
add_action( 'rest_api_init', 'afoideli_enquiry_early_size', 0 );

/**
 * Registers the two routes.
 */
function afoideli_enquiry_routes() {
	register_rest_route(
		AFOIDELI_ENQUIRY_NAMESPACE,
		'/enquiry',
		array(
			'methods'             => 'POST',
			'callback'            => 'afoideli_enquiry_rest_send',
			'permission_callback' => '__return_true',
		)
	);
	register_rest_route(
		AFOIDELI_ENQUIRY_NAMESPACE,
		'/enquiry/token',
		array(
			'methods'             => 'GET',
			'callback'            => 'afoideli_enquiry_rest_token',
			'permission_callback' => '__return_true',
		)
	);
}
add_action( 'rest_api_init', 'afoideli_enquiry_routes' );

/**
 * The addresses the routes print in the page's config block (SPEC 6), for the form's script.
 *
 * @return array{send: string, token: string}
 */
function afoideli_enquiry_addresses() {
	return array(
		'send'  => rest_url( AFOIDELI_ENQUIRY_NAMESPACE . '/enquiry' ),
		'token' => rest_url( AFOIDELI_ENQUIRY_NAMESPACE . '/enquiry/token' ),
	);
}

/**
 * The origins of the site's own pages: the home address's and WordPress's home's, each over http and https, and the
 * request's own host (with its port, in the scheme it was asked in) only when that host is one of theirs. A Host header
 * names any host a client likes: a browser led by DNS rebinding sends a foreign one with its matching Origin.
 *
 * @return string[] Lower-case origins, without a trailing slash.
 */
function afoideli_enquiry_origins() {
	$origins = array();
	$hosts   = array();
	foreach ( array( afoideli_home(), home_url() ) as $home ) {
		$parts = wp_parse_url( $home );
		if ( is_array( $parts ) && isset( $parts['scheme'], $parts['host'] ) ) {
			$host    = strtolower( $parts['host'] );
			$hosts[] = $host;
			foreach ( array( 'http', 'https' ) as $scheme ) {
				$origins[] = $scheme . '://' . $host . ( isset( $parts['port'] ) ? ':' . $parts['port'] : '' );
			}
		}
	}
	$host = isset( $_SERVER['HTTP_HOST'] ) ? strtolower( (string) $_SERVER['HTTP_HOST'] ) : ''; // phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized -- compared, never printed.
	if ( 1 === preg_match( '/^([a-z0-9.-]+)(?::[0-9]{1,5})?\z|^(\[[0-9a-f:.]+\])(?::[0-9]{1,5})?\z/', $host, $match ) ) {
		$name = '' !== $match[1] ? $match[1] : $match[2];
		if ( in_array( $name, $hosts, true ) ) {
			$origins[] = ( is_ssl() ? 'https://' : 'http://' ) . $host;
		}
	}
	/**
	 * Filters the origins whose pages may send enquiries: by default the site's home address's (http and https) and the
	 * request's own when its host is the site's. A site whose pages are served from another domain than the one its REST
	 * API answers on adds that domain's origin; so does one whose home is written as a Unicode domain (its punycode).
	 *
	 * @param string[] $origins Lower-case origins such as "https://example.gr".
	 */
	return array_map( 'strtolower', array_filter( (array) apply_filters( 'afoideli_enquiry_origins', array_values( array_unique( $origins ) ) ), 'is_string' ) );
}

/**
 * Whether a request comes from the site's own pages: a browser's Sec-Fetch-Site, when sent, is "same-origin"; its
 * Origin, when sent, is the site's. A POST must name its Origin, as every browser does.
 *
 * @param WP_REST_Request $request The request.
 * @param bool            $post    Whether the Origin header is required.
 * @return bool
 */
function afoideli_enquiry_same_origin( $request, $post ) {
	$fetch = $request->get_header( 'sec_fetch_site' );
	if ( null !== $fetch && 'same-origin' !== strtolower( $fetch ) ) {
		return false;
	}
	$origin = $request->get_header( 'origin' );
	if ( null === $origin || '' === $origin ) {
		return ! $post;
	}
	return in_array( strtolower( rtrim( $origin, '/' ) ), afoideli_enquiry_origins(), true );
}

/**
 * Whether the request's address names a parameter other than WordPress's own route (rest_route, with plain
 * permalinks): the form's script never sends one (_method, _envelope, _jsonp…).
 *
 * @param WP_REST_Request $request The request.
 * @return bool
 */
function afoideli_enquiry_foreign_query( $request ) {
	return array() !== array_diff( array_keys( (array) $request->get_query_params() ), array( 'rest_route' ) );
}

/**
 * A JSON answer that no cache keeps.
 *
 * @param array $data   The answer.
 * @param int   $status The status.
 * @return WP_REST_Response
 */
function afoideli_enquiry_answer( $data, $status = 200 ) {
	$response = new WP_REST_Response( $data, $status );
	$response->header( 'Cache-Control', 'no-store' );
	$response->header( 'X-Robots-Tag', 'noindex' );
	return $response;
}

/**
 * GET afoideli/v1/enquiry/token: a fresh token, or a refusal for a request from another site's page.
 *
 * @param WP_REST_Request $request The request.
 * @return WP_REST_Response
 */
function afoideli_enquiry_rest_token( $request ) {
	if ( ! afoideli_enquiry_same_origin( $request, false ) || afoideli_enquiry_foreign_query( $request ) ) {
		return afoideli_enquiry_answer( array( 'outcome' => 'refused' ), 403 );
	}
	return afoideli_enquiry_answer( array( 'token' => afoideli_enquiry_issue_token( afoideli_enquiry_now() ) ) );
}

/**
 * POST afoideli/v1/enquiry: the enquiry, answered with the site's result.
 *
 * @param WP_REST_Request $request The request.
 * @return WP_REST_Response
 */
function afoideli_enquiry_rest_send( $request ) {
	$length = (string) $request->get_header( 'content_length' );
	$body   = $request->get_body();
	if ( 1 !== preg_match( '/^[0-9]{1,9}\z/', $length ) || (int) $length > AFOIDELI_ENQUIRY_MAX_BODY || strlen( $body ) > AFOIDELI_ENQUIRY_MAX_BODY ) {
		return afoideli_enquiry_answer( array( 'outcome' => 'refused' ), 413 );
	}
	$type = (string) $request->get_header( 'content_type' );
	if ( 1 !== preg_match( '/^application\/x-www-form-urlencoded(?:[ \t]*;[ \t]*charset=utf-8)?\z/i', $type )
		|| ! afoideli_enquiry_same_origin( $request, true ) || afoideli_enquiry_foreign_query( $request ) || array() !== $request->get_file_params() ) {
		return afoideli_enquiry_answer( array( 'outcome' => 'refused' ) );
	}
	$pairs = afoideli_enquiry_parse_body( $body );
	if ( null === $pairs ) {
		return afoideli_enquiry_answer( array( 'outcome' => 'refused' ) );
	}
	return afoideli_enquiry_answer( afoideli_enquiry_handle( $pairs, afoideli_enquiry_client_address(), afoideli_enquiry_now() ) );
}
