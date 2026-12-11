<?php
/**
 * The token that dates a form (lib/mail/form-token.ts): the time it was issued, signed with a key that never leaves the
 * server, `<milliseconds in base 36>.<HMAC-SHA256 in base64url>`. A form sent sooner than MIN_FILL_MS after its token was
 * issued is too early; one older than a day, or signed with another key, or altered, is expired and the answer carries
 * a new token. Nothing about the visitor is in a token.
 *
 * The Node server signs the time into the form when it draws the page. A WordPress page may come from a page cache
 * hours old, so here the form's script asks the token route for a fresh one when the visitor first touches the form
 * (inc/enquiry/rest.php), and the pack's pages carry the token input empty. The key is derived from wp_salt( 'nonce' )
 * (the NONCE_KEY and NONCE_SALT of wp-config.php) with HKDF-SHA256 under a label of this use's own, so the salt itself
 * is never used as it is; new salts make every outstanding token expired, which the form answers by sending again.
 *
 * A token sends one message: once it has, it is kept as spent (a transient, by its keyed hash) until its day is over,
 * as the Node server keeps it in memory (createSpentTokens).
 *
 * @package afoideli
 */

defined( 'ABSPATH' ) || exit;

/** How long a token stays good, in milliseconds: a day (MAX_FORM_AGE_MS). */
const AFOIDELI_ENQUIRY_MAX_FORM_AGE_MS = 86400000;

/** A token's shape: the issued time in base 36, a dot, 43 characters of base64url. */
const AFOIDELI_ENQUIRY_TOKEN = '/^([0-9a-z]{1,11})\.([A-Za-z0-9_-]{43})\z/';

/**
 * A key of the enquiry's own, derived from WordPress's salt with HKDF-SHA256 under a label.
 *
 * @param string $label What the key is for.
 * @return string 32 raw bytes.
 */
function afoideli_enquiry_key( $label ) {
	static $keys = array();
	if ( ! isset( $keys[ $label ] ) ) {
		$keys[ $label ] = hash_hkdf( 'sha256', wp_salt( 'nonce' ), 32, 'afoideli/enquiry/' . $label . '/v1' );
	}
	return $keys[ $label ];
}

/**
 * The milliseconds since the epoch, as Date.now() gives them.
 *
 * @return int
 */
function afoideli_enquiry_now() {
	return (int) floor( microtime( true ) * 1000 );
}

/**
 * A token's signature of its issued time.
 *
 * @param string $key    The key.
 * @param string $issued The time in base 36.
 * @return string base64url, no padding.
 */
function afoideli_enquiry_signature( $key, $issued ) {
	return rtrim( strtr( base64_encode( hash_hmac( 'sha256', 'afoideli enquiry form ' . $issued, $key, true ) ), '+/', '-_' ), '=' );
}

/**
 * A token for a form at `$now` (issueFormToken).
 *
 * @param int         $now The milliseconds.
 * @param string|null $key The key; the site's when null.
 * @return string
 */
function afoideli_enquiry_issue_token( $now, $key = null ) {
	$key    = null === $key ? afoideli_enquiry_key( 'form-token' ) : $key;
	$issued = base_convert( (string) max( 0, (int) $now ), 10, 36 );
	return $issued . '.' . afoideli_enquiry_signature( $key, $issued );
}

/**
 * Whether a value has a token's shape at all (isTokenShaped): one the form never sends is refused, not renewed.
 *
 * @param string $token The value.
 * @return bool
 */
function afoideli_enquiry_token_shaped( $token ) {
	return is_string( $token ) && 1 === preg_match( AFOIDELI_ENQUIRY_TOKEN, $token );
}

/**
 * Whether a form with this token may be sent at `$now` (checkFormToken): "ok", "early" or "expired".
 *
 * @param string      $token The token.
 * @param int         $now   The milliseconds.
 * @param string|null $key   The key; the site's when null.
 * @return string
 */
function afoideli_enquiry_check_token( $token, $now, $key = null ) {
	$key = null === $key ? afoideli_enquiry_key( 'form-token' ) : $key;
	if ( ! is_string( $token ) || 1 !== preg_match( AFOIDELI_ENQUIRY_TOKEN, $token, $match ) ) {
		return 'expired';
	}
	if ( ! hash_equals( afoideli_enquiry_signature( $key, $match[1] ), $match[2] ) ) {
		return 'expired';
	}
	$age = $now - (int) base_convert( $match[1], 36, 10 );
	if ( $age > AFOIDELI_ENQUIRY_MAX_FORM_AGE_MS || $age < -AFOIDELI_ENQUIRY_MAX_FORM_AGE_MS ) {
		return 'expired';
	}
	return $age < AFOIDELI_ENQUIRY_MIN_FILL_MS ? 'early' : 'ok';
}

/**
 * Marks a token spent (SpentTokens.take): false when it already sent a message. Kept for a day from now.
 *
 * @param string $token The token.
 * @return bool
 */
function afoideli_enquiry_take_token( $token ) {
	$name = afoideli_enquiry_store_name( 't', $token );
	if ( false !== get_transient( $name ) ) {
		return false;
	}
	afoideli_enquiry_store_set( $name, 1, (int) ( AFOIDELI_ENQUIRY_MAX_FORM_AGE_MS / 1000 ) );
	return true;
}
