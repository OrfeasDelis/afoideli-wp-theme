<?php
/**
 * How many enquiries the site takes (lib/mail/limits.ts), in three sets of fixed windows:
 *   - per client address (an IPv6 address by its /64): every request the endpoint reads, refused or not, five in ten
 *     minutes and twenty in a day;
 *   - per network (an IPv4 /24, an IPv6 /48): the messages handed to the mail, ten an hour and thirty a day; looked at,
 *     not counted, when a request comes, so a network that has sent its share is told at once;
 *   - for the whole site: the messages handed to the mail, thirty an hour and a hundred and fifty a day.
 * A message is counted in the last two only once every check has passed, just before it goes. A window is the Node
 * site's (lib/security/rate-limit.ts, createWindowLimiter): it starts with its first hit and counts every hit until its
 * time has passed; a hit past the limit is refused. The counts are transients (inc/enquiry/store.php).
 *
 * The client address is the connection's, REMOTE_ADDR, and nothing else by default: a header such as X-Forwarded-For is
 * written by whoever sends the request. A site behind a reverse proxy or a CDN names the address it trusts with the
 * filter afoideli_enquiry_client_address (lib/security/client-address.ts reads the last X-Forwarded-For entry because
 * the Node site's own front proxy writes it). Anything that is not an IPv4 or IPv6 address counts as "unknown", a key of
 * its own.
 *
 * @package afoideli
 */

defined( 'ABSPATH' ) || exit;

/** The windows of each set: [ limit, milliseconds ] (ENQUIRY_LIMITS). */
const AFOIDELI_ENQUIRY_LIMITS = array(
	'address' => array( array( 5, 600000 ), array( 20, 86400000 ) ),
	'network' => array( array( 10, 3600000 ), array( 30, 86400000 ) ),
	'site'    => array( array( 30, 3600000 ), array( 150, 86400000 ) ),
);

/** The scope letter of each set's transients. */
const AFOIDELI_ENQUIRY_SCOPES = array(
	'address' => 'a',
	'network' => 'n',
	'site'    => 's',
);

/**
 * An address in one form per visitor (client-address.ts, normalize): lowercase, an IPv4 address written in IPv6 form as
 * the IPv4 address; null for anything that is not an address.
 *
 * @param mixed $text The address as given.
 * @return string|null
 */
function afoideli_enquiry_normalize_address( $text ) {
	if ( ! is_string( $text ) || ! afoideli_enquiry_is_utf8( $text ) ) {
		return null;
	}
	try {
		$lower = strtolower( afoideli_enquiry_js_trim( $text ) );
	} catch ( Afoideli_Enquiry_Unreadable $error ) {
		return null;
	}
	if ( strlen( $lower ) > 45 || str_contains( $lower, '%' ) ) {
		return null;
	}
	if ( false !== filter_var( $lower, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4 ) ) {
		return $lower;
	}
	if ( false === filter_var( $lower, FILTER_VALIDATE_IP, FILTER_FLAG_IPV6 ) ) {
		return null;
	}
	$bytes = inet_pton( $lower );
	if ( false !== $bytes && str_repeat( "\0", 10 ) . "\xff\xff" === substr( $bytes, 0, 12 ) ) {
		return (string) inet_ntop( substr( $bytes, 12 ) );
	}
	return $lower;
}

/**
 * The address of the request: REMOTE_ADDR, as the afoideli_enquiry_client_address filter may change it, normalized;
 * "unknown" when it is not an address.
 *
 * @return string
 */
function afoideli_enquiry_client_address() {
	$remote = isset( $_SERVER['REMOTE_ADDR'] ) ? (string) $_SERVER['REMOTE_ADDR'] : ''; // phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized -- normalized below, never printed.
	/**
	 * Filters the client address the enquiry's limits count a request under. By default the connection's own address
	 * (REMOTE_ADDR). Behind a reverse proxy or a CDN every request comes from the proxy's address, so one visitor's five
	 * requests would close the form to everyone for ten minutes: return the visitor's address from the header the proxy
	 * writes, and only from a header that the proxy alone can set (never trust X-Forwarded-For as a visitor sent it).
	 *
	 * @param string $address REMOTE_ADDR.
	 */
	$address = apply_filters( 'afoideli_enquiry_client_address', $remote );
	$address = afoideli_enquiry_normalize_address( $address );
	return null === $address ? 'unknown' : $address;
}

/**
 * The key an address counts under in its own windows (limitKeyOf): an IPv4 address itself, an IPv6 address its /64.
 *
 * @param string $address A normalized address, or "unknown".
 * @return string
 */
function afoideli_enquiry_limit_key( $address ) {
	if ( ! str_contains( $address, ':' ) ) {
		return $address;
	}
	$bytes = inet_pton( $address );
	return false === $bytes ? $address : bin2hex( substr( $bytes, 0, 8 ) ) . '::/64';
}

/**
 * The network an address counts under (networkKeyOf): an IPv4 address's /24, an IPv6 address's /48.
 *
 * @param string $address A normalized address, or "unknown".
 * @return string
 */
function afoideli_enquiry_network_key( $address ) {
	if ( 1 === preg_match( '/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\z/', $address ) ) {
		return implode( '.', array_slice( explode( '.', $address ), 0, 3 ) ) . '.0/24';
	}
	if ( ! str_contains( $address, ':' ) ) {
		return $address;
	}
	$bytes = inet_pton( $address );
	return false === $bytes ? $address : bin2hex( substr( $bytes, 0, 6 ) ) . '::/48';
}

/**
 * One set's windows for a key, each [ start, count ] or null, as stored.
 *
 * @param string $set "address", "network" or "site".
 * @param string $key What the windows count.
 * @return array
 */
function afoideli_enquiry_windows( $set, $key ) {
	$stored = get_transient( afoideli_enquiry_store_name( AFOIDELI_ENQUIRY_SCOPES[ $set ], $key ) );
	$list   = array();
	foreach ( AFOIDELI_ENQUIRY_LIMITS[ $set ] as $index => $limit ) {
		$window         = is_array( $stored ) && isset( $stored[ $index ] ) && is_array( $stored[ $index ] ) && 2 === count( $stored[ $index ] ) ? array_map( 'intval', array_values( $stored[ $index ] ) ) : null;
		$list[ $index ] = $window;
	}
	return $list;
}

/**
 * A window after one more hit at `$now` (rate-limit.ts, counted): a new window when the old one has passed.
 *
 * @param array|null $window [ start, count ], or null.
 * @param int        $now    The milliseconds.
 * @param int        $length The window's length in milliseconds.
 * @return array
 */
function afoideli_enquiry_counted( $window, $now, $length ) {
	return null === $window || $now - $window[0] >= $length ? array( $now, 1 ) : array( $window[0], $window[1] + 1 );
}

/**
 * Counts a hit for a key in each window of a set (WindowLimiter.hit, for each limit) and stores them; returns whether
 * every window is within its limit.
 *
 * @param string $set "address", "network" or "site".
 * @param string $key What the windows count.
 * @param int    $now The milliseconds.
 * @return bool
 */
function afoideli_enquiry_hit( $set, $key, $now ) {
	$windows = afoideli_enquiry_windows( $set, $key );
	$within  = true;
	$lives   = 1;
	foreach ( AFOIDELI_ENQUIRY_LIMITS[ $set ] as $index => $limit ) {
		$windows[ $index ] = afoideli_enquiry_counted( $windows[ $index ], $now, $limit[1] );
		$within            = $within && $windows[ $index ][1] <= $limit[0];
		$lives             = max( $lives, (int) ceil( ( $windows[ $index ][0] + $limit[1] - $now ) / 1000 ) );
	}
	afoideli_enquiry_store_set( afoideli_enquiry_store_name( AFOIDELI_ENQUIRY_SCOPES[ $set ], $key ), $windows, $lives );
	return $within;
}

/**
 * Whether a key has room in every window of a set for one more hit, without counting it (WindowLimiter.peek).
 *
 * @param string $set "address", "network" or "site".
 * @param string $key What the windows count.
 * @param int    $now The milliseconds.
 * @return bool
 */
function afoideli_enquiry_room( $set, $key, $now ) {
	$windows = afoideli_enquiry_windows( $set, $key );
	foreach ( AFOIDELI_ENQUIRY_LIMITS[ $set ] as $index => $limit ) {
		if ( afoideli_enquiry_counted( $windows[ $index ], $now, $limit[1] )[1] > $limit[0] ) {
			return false;
		}
	}
	return true;
}

/**
 * Counts a request in its address's windows (every request, refused or not); false once the address is past one of
 * them, or once its network has sent all the messages its windows allow (EnquiryLimits.fromAddress).
 *
 * @param string $address The client address.
 * @param int    $now     The milliseconds.
 * @return bool
 * @throws Afoideli_Enquiry_Busy When the lock cannot be had or made.
 */
function afoideli_enquiry_from_address( $address, $now ) {
	return afoideli_enquiry_locked(
		static function () use ( $address, $now ) {
			return afoideli_enquiry_hit( 'address', afoideli_enquiry_limit_key( $address ), $now ) && afoideli_enquiry_room( 'network', afoideli_enquiry_network_key( $address ), $now );
		}
	);
}

/**
 * The window with no room for one more message: "network", "site", or null (EnquiryLimits.full). Counts nothing.
 *
 * @param string $address The client address.
 * @param int    $now     The milliseconds.
 * @return string|null
 */
function afoideli_enquiry_full( $address, $now ) {
	if ( ! afoideli_enquiry_room( 'network', afoideli_enquiry_network_key( $address ), $now ) ) {
		return 'network';
	}
	return afoideli_enquiry_room( 'site', 'site', $now ) ? null : 'site';
}

/**
 * Counts a message about to be handed to the mail, in its network's windows and the site's (EnquiryLimits.sending).
 *
 * @param string $address The client address.
 * @param int    $now     The milliseconds.
 */
function afoideli_enquiry_sending( $address, $now ) {
	afoideli_enquiry_hit( 'network', afoideli_enquiry_network_key( $address ), $now );
	afoideli_enquiry_hit( 'site', 'site', $now );
}
