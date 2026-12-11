<?php
/**
 * The router (SPEC.md, section 6): decides at do_parse_request whether a front-end request is the pack's, before
 * WordPress parses it or queries the database.
 *
 * 1. The path is taken relative to the site's home path; /en or /en/… is English, anything else Greek. Paths under
 *    /wp-, wp-admin, REST, AJAX, cron and XML-RPC are left to WordPress untouched. WordPress's search (?s=) on a
 *    language's home goes to the site's search page (302); a request that names another of WordPress's public query
 *    variables (?p=, ?page_id=, ?preview=, ?feed=, ?rest_route=, a plugin's own…) is WordPress's.
 * 2. A path in redirects.json answers 301 to its target (GET and HEAD), query kept.
 * 3. A key of the language's index is a pack page: WordPress's own parsing and its main query are skipped, the answer
 *    is 200 and views/pack-page.php prints the record. An address not in its canonical form answers 301 to it (GET
 *    and HEAD), query kept. Other methods (a form posted back to the page) get the page as GET does, never a redirect
 *    that would drop their body.
 * 4. Anything else is WordPress's: pages, posts, WooCommerce, printed in the frame of /__frame; what WordPress cannot
 *    find is 404.php, which prints /__not-found. With "Plain" permalinks, where WordPress reads no path, an address
 *    other than the home is Not found.
 *
 * When the pack, or a language's index, cannot be read, pages answer 503 with a plain notice (inc/render.php).
 * No rewrite rule is involved, so nothing is written to the database and nothing needs flushing.
 *
 * @package afoideli
 */

defined( 'ABSPATH' ) || exit;

/**
 * The decisions the router took for this request.
 *
 * @param array|null $set Values to merge in.
 * @return array{lang?: string, page?: array, kind?: string, redirect?: string, status?: int, fail?: int, broken?: bool}
 */
function afoideli_route_state( $set = null ) {
	static $state = array();
	if ( is_array( $set ) ) {
		$state = array_merge( $state, $set );
	}
	return $state;
}

/**
 * Whether this is a front-end request the router may look at.
 *
 * @return bool
 */
function afoideli_is_front_request() {
	if ( is_admin() || wp_doing_ajax() || wp_doing_cron() || ! wp_using_themes() ) {
		return false;
	}
	foreach ( array( 'REST_REQUEST', 'XMLRPC_REQUEST', 'WP_CLI', 'IFRAME_REQUEST' ) as $constant ) {
		if ( defined( $constant ) && constant( $constant ) ) {
			return false;
		}
	}
	return true;
}

/**
 * The request's method, upper case.
 *
 * @return string
 */
function afoideli_request_method() {
	return isset( $_SERVER['REQUEST_METHOD'] ) ? strtoupper( sanitize_text_field( wp_unslash( $_SERVER['REQUEST_METHOD'] ) ) ) : 'GET';
}

/**
 * The current request as the site sees it.
 *
 * @return array|null [ path, query, rel, lang, key, site_path ], or null when the path is outside the home path or
 *                    under /wp-. "path" is the decoded path as requested, "rel" the same relative to the home path.
 */
function afoideli_current_request() {
	static $request = false;
	if ( false !== $request ) {
		return $request;
	}
	$request = null;

	// phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized -- compared with keys only, never printed or used as a file path.
	$uri   = isset( $_SERVER['REQUEST_URI'] ) ? (string) wp_unslash( $_SERVER['REQUEST_URI'] ) : '/';
	$at    = strpos( $uri, '?' );
	$path  = rawurldecode( false === $at ? $uri : substr( $uri, 0, $at ) );
	$query = false === $at ? '' : substr( $uri, $at + 1 );
	$at    = strpos( $path, '#' );
	if ( false !== $at ) {
		$path = substr( $path, 0, $at );
	}
	if ( '' === $path || '/' !== $path[0] ) {
		return null;
	}

	$home = afoideli_home_path();
	if ( '' === $home ) {
		$rel = $path;
	} elseif ( $path === $home ) {
		$rel = '/';
	} elseif ( str_starts_with( $path, $home . '/' ) ) {
		$rel = substr( $path, strlen( $home ) );
	} else {
		return null;
	}
	if ( str_starts_with( $rel, '/wp-' ) ) {
		return null;
	}

	if ( '/en' === $rel || str_starts_with( $rel, '/en/' ) ) {
		$lang = 'en';
		$key  = '/' . trim( substr( $rel, 3 ), '/' );
	} else {
		$lang = 'el';
		$key  = '/' . trim( $rel, '/' );
	}
	$request = array(
		'path'      => $path,
		'query'     => $query,
		'rel'       => $rel,
		'lang'      => $lang,
		'key'       => $key,
		'site_path' => 'en' === $lang ? ( '/' === $key ? '/en' : '/en' . $key ) : $key,
	);
	return $request;
}

/**
 * The language of this request: "el" or "en", from the path (also for WordPress's own pages and its 404).
 *
 * @return string
 */
function afoideli_lang() {
	$state = afoideli_route_state();
	if ( isset( $state['lang'] ) ) {
		return $state['lang'];
	}
	$request = afoideli_current_request();
	return null !== $request ? $request['lang'] : 'el';
}

/**
 * The current pack page's record, or null on WordPress's own pages. On the Not found page it is /__not-found.
 *
 * @return array|null
 */
function afoideli_page() {
	$state = afoideli_route_state();
	return isset( $state['page'] ) ? $state['page'] : null;
}

/**
 * What the current page is: "pack" (a page of the site), "not-found" (the site's Not found page) or "wp".
 *
 * @return string
 */
function afoideli_page_kind() {
	$state = afoideli_route_state();
	return isset( $state['kind'] ) ? $state['kind'] : 'wp';
}

/**
 * Whether the request names one of WordPress's public query variables (core's and those plugins register), so that
 * WordPress must answer it: a preview, a shortlink, a search, a feed, REST without pretty permalinks, a payment
 * gateway's callback. Only the query string is read: a form's fields never change which page answers. The router asks
 * this on a language's home and on addresses that are not pages of the site; a page of the site other than a home
 * keeps its address whatever its query.
 *
 * @param WP $wp The WordPress environment.
 * @return bool
 */
function afoideli_wordpress_query_requested( $wp ) {
	if ( empty( $_GET ) ) { // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- only the names are read.
		return false;
	}
	$vars = apply_filters( 'query_vars', $wp->public_query_vars ); // Core's filter, read here as parse_request() would.
	foreach ( (array) $vars as $var ) {
		if ( is_string( $var ) && isset( $_GET[ $var ] ) ) { // phpcs:ignore WordPress.Security.NonceVerification.Recommended
			return true;
		}
	}
	return false;
}

/**
 * The address a request is sent to, query kept: the request's query is added unless the target brings its own.
 *
 * @param string $site_path The target's site path.
 * @param string $query     The request's query string, without "?".
 * @return string
 */
function afoideli_redirect_address( $site_path, $query ) {
	$url = afoideli_url( $site_path );
	if ( '' !== $query && ! str_contains( $site_path, '?' ) ) {
		$at  = strpos( $url, '#' );
		$url = false === $at ? $url . '?' . $query : substr( $url, 0, $at ) . '?' . $query . substr( $url, $at );
	}
	return $url;
}

/**
 * Whether the request's address is the canonical form of its site path: the home's host and the path that
 * afoideli_url() gives (the slash of the permalink setting; /en/ for /en).
 *
 * @param array $request afoideli_current_request().
 * @return bool
 */
function afoideli_is_canonical( $request ) {
	$canonical = afoideli_home_path() . afoideli_url_path( $request['site_path'] );
	if ( $canonical !== $request['path'] ) {
		return false;
	}
	if ( ! isset( $_SERVER['HTTP_HOST'] ) ) {
		return true;
	}
	// The host of the home address as stored, or as filtered (a plugin that gives each language its own domain).
	$asked = strtolower( sanitize_text_field( wp_unslash( $_SERVER['HTTP_HOST'] ) ) );
	$hosts = array();
	foreach ( array( afoideli_home(), home_url() ) as $home ) {
		$host = wp_parse_url( $home, PHP_URL_HOST );
		$port = wp_parse_url( $home, PHP_URL_PORT );
		if ( is_string( $host ) ) {
			$hosts[] = strtolower( $host ) . ( $port ? ':' . $port : '' );
			$hosts[] = strtolower( $host ) . ':' . ( $port ? $port : ( is_ssl() ? '443' : '80' ) );
		}
	}
	return array() === $hosts || in_array( $asked, $hosts, true );
}

/**
 * The router itself, on do_parse_request.
 *
 * @param bool         $parse Whether WordPress should parse the request.
 * @param WP           $wp    The WordPress environment.
 * @param array|string $extra Query variables passed to WP::main() (wp-admin's lists); the router stays out then.
 * @return bool False when the router answered (a pack page, a redirect), so WordPress does not parse or query.
 */
function afoideli_parse_request( $parse, $wp, $extra = '' ) {
	if ( ! $parse || ! empty( $extra ) || ! afoideli_is_front_request() ) {
		return $parse;
	}
	$request = afoideli_current_request();
	if ( null === $request ) {
		return $parse;
	}
	afoideli_route_state( array( 'lang' => $request['lang'] ) );

	if ( ! afoideli_pack_ready() ) {
		afoideli_route_state( array( 'broken' => true ) );
		return $parse;
	}
	$safe_method = in_array( afoideli_request_method(), array( 'GET', 'HEAD' ), true );

	// A search form of WordPress's submits ?s= to the language's home: it goes to the site's search page.
	$terms = isset( $_GET['s'] ) && is_string( $_GET['s'] ) ? sanitize_text_field( wp_unslash( $_GET['s'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Recommended
	if ( $safe_method && '/' === $request['key'] && '' !== $terms ) {
		afoideli_route_state( array( 'redirect' => afoideli_search_url( $request['lang'], $terms ), 'status' => 302 ) );
		$wp->query_vars = array();
		return false;
	}
	// WordPress's own addresses hang on a language's home (?p=, ?page_id=, ?m=, ?rest_route=…) or on an address that is
	// not a page of the site. A page of the site answers at its address whatever its query: the configurators keep a
	// selection there under names that are also query variables of WordPress's (w, m).
	$own_page = '/' !== $request['key'] && ! str_starts_with( $request['key'], '/__' ) && afoideli_pack_has( $request['lang'], $request['key'] );
	if ( ! $own_page && afoideli_wordpress_query_requested( $wp ) ) {
		return $parse;
	}
	if ( $safe_method ) {
		$redirects = afoideli_redirects();
		if ( isset( $redirects[ $request['site_path'] ] ) ) {
			afoideli_route_state( array( 'redirect' => afoideli_redirect_address( $redirects[ $request['site_path'] ], $request['query'] ) ) );
			$wp->query_vars = array();
			return false;
		}
	}

	// A language whose index cannot be read cannot say which of its addresses are pages: none is answered as Not found.
	if ( in_array( $request['lang'], (array) afoideli_manifest_value( 'langs', array() ), true ) && null === afoideli_index( 'pages-' . $request['lang'] ) ) {
		afoideli_route_state( array( 'fail' => 503 ) );
		$wp->query_vars = array();
		return false;
	}
	// The special pages are printed by the templates, never answered at an address of their own.
	if ( str_starts_with( $request['key'], '/__' ) || ! afoideli_pack_has( $request['lang'], $request['key'] ) ) {
		// With "Plain" permalinks WordPress reads no path and would show its front page at any address: an address
		// that is neither the home nor a page of the site is Not found.
		if ( '' === (string) get_option( 'permalink_structure' ) && ! in_array( $request['rel'], array( '/', '/index.php' ), true ) ) {
			add_filter( 'request', 'afoideli_request_not_found' );
		}
		return $parse;
	}

	$wp->query_vars = array();
	$wp->request    = trim( $request['rel'], '/' );
	if ( $safe_method && ! afoideli_is_canonical( $request ) ) {
		afoideli_route_state( array( 'redirect' => afoideli_redirect_address( $request['site_path'], $request['query'] ) ) );
		return false;
	}
	$record = afoideli_pack_page( $request['lang'], $request['key'] );
	if ( null === $record ) {
		afoideli_route_state( array( 'fail' => 503 ) );
		return false;
	}
	afoideli_route_state(
		array(
			'page' => $record,
			'kind' => 'pack',
		)
	);
	return false;
}
add_filter( 'do_parse_request', 'afoideli_parse_request', 10, 3 );

/**
 * Asks WordPress for its 404 (with "Plain" permalinks, for an address WordPress cannot read).
 *
 * @param array $vars The query variables WordPress parsed.
 * @return array
 */
function afoideli_request_not_found( $vars ) {
	$vars['error'] = '404';
	return $vars;
}

/**
 * Makes a record of the pack the current page when WordPress itself chose the template: /__not-found for its 404,
 * or / for its front page.
 *
 * @param string $key  "/__not-found" or "/".
 * @param string $kind "not-found" or "pack".
 * @return array|null The record, or null when it cannot be read.
 */
function afoideli_use_record( $key, $kind ) {
	$record = afoideli_pack_page( afoideli_lang(), $key );
	if ( null !== $record ) {
		afoideli_route_state(
			array(
				'page' => $record,
				'kind' => $kind,
			)
		);
		afoideli_prepare_pack_head();
	}
	return $record;
}

/**
 * Once WordPress is set up: on a pack page, keeps WordPress's canonical redirect off and sends the pack's headers.
 */
function afoideli_on_wp() {
	if ( 'pack' !== afoideli_page_kind() ) {
		return;
	}
	remove_action( 'template_redirect', 'redirect_canonical' );
	afoideli_prepare_pack_head();
	status_header( 200 );
}
add_action( 'wp', 'afoideli_on_wp', 1 );

/**
 * The headers of a pack page: UTF-8 (the pack's encoding), and noindex while the site is not in production.
 *
 * @param array $headers The headers WordPress is about to send.
 * @return array
 */
function afoideli_headers( $headers ) {
	if ( 'pack' === afoideli_page_kind() ) {
		$headers['Content-Type'] = 'text/html; charset=UTF-8';
		if ( 'production' !== afoideli_stage() ) {
			$headers['X-Robots-Tag'] = 'noindex, nofollow';
		}
	}
	return $headers;
}
add_filter( 'wp_headers', 'afoideli_headers' );

/**
 * Whether WordPress is about to print an HTML page (not a feed, robots.txt, a sitemap or a trackback).
 *
 * @return bool
 */
function afoideli_prints_html() {
	return ! ( is_feed() || is_robots() || is_favicon() || is_trackback() || get_query_var( 'sitemap' ) || get_query_var( 'sitemap-stylesheet' ) );
}

/**
 * Acts on the router's decisions before any template: the redirects, the plain page when the pack cannot be read,
 * and WordPress's ?s= search sent to the site's search page.
 */
function afoideli_template_redirect() {
	$state = afoideli_route_state();
	if ( ! empty( $state['redirect'] ) ) {
		wp_safe_redirect( $state['redirect'], isset( $state['status'] ) ? $state['status'] : 301, 'Afoi Deli' );
		exit;
	}
	if ( ! empty( $state['fail'] ) ) {
		afoideli_unavailable( $state['fail'] );
	}
	if ( ! empty( $state['broken'] ) && afoideli_prints_html() ) {
		afoideli_unavailable( 503 );
	}
	if ( is_search() ) {
		afoideli_search_redirect();
	}
	// WordPress's 404 prints the site's Not found page of the request's language (404.php).
	if ( is_404() && afoideli_prints_html() ) {
		afoideli_use_record( '/__not-found', 'not-found' );
	}
}
add_action( 'template_redirect', 'afoideli_template_redirect', 1 );

/**
 * Sends WordPress's search (?s=) to the site's search page in the request's language (SPEC.md: /search with q).
 */
function afoideli_search_redirect() {
	if ( ! afoideli_pack_ready() ) {
		return;
	}
	wp_safe_redirect( afoideli_search_url( afoideli_lang(), get_search_query( false ) ), 302, 'Afoi Deli' );
	exit;
}

/**
 * The address of the site's search page of a language, with the words as its q.
 *
 * @param string $lang  "el" or "en".
 * @param string $terms The words, or "".
 * @return string
 */
function afoideli_search_url( $lang, $terms ) {
	$url = afoideli_url( 'en' === $lang ? '/en/search' : '/search' );
	return '' === $terms ? $url : $url . '?q=' . rawurlencode( $terms );
}

/**
 * Pack pages print views/pack-page.php, whatever template WordPress would have chosen.
 *
 * @param string $template The template WordPress chose.
 * @return string
 */
function afoideli_template_include( $template ) {
	return 'pack' === afoideli_page_kind() ? get_template_directory() . '/views/pack-page.php' : $template;
}
add_filter( 'template_include', 'afoideli_template_include', 99 );
