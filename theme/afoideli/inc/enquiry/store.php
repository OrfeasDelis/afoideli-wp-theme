<?php
/**
 * What the enquiry keeps between requests, and the only place it writes: transients, each named
 * `afoideli_enq_<a|n|s|t>_<32 hex>`, the hex a keyed hash (HMAC-SHA256 under a key derived from the salt) of what they
 * count, so no transient's name or value holds an address, a name or a word of a request:
 *   - a: the windows of one client address (inc/enquiry/limits.php), for a day at most;
 *   - n: the windows of one network, for a day at most;
 *   - s: the site's windows, for a day at most;
 *   - t: a token that has sent its message (inc/enquiry/token.php), for a day.
 * Each expires by itself. With a persistent object cache they live there and the database is not touched; without one
 * WordPress keeps them in the options table, as `_transient_…` rows that it removes once expired.
 *
 * The Node server keeps the same counts in one process's memory, where no two requests run at once. PHP runs requests
 * side by side, so each step that looks at a count and then changes it holds a lock (afoideli_enquiry_locked()): an
 * empty file in WordPress's temporary folder, locked with flock, so that parallel requests on one server cannot pass a
 * limit together or send twice with one token. Several web servers behind one site share the transients through the
 * object cache but not the lock.
 *
 * @package afoideli
 */

defined( 'ABSPATH' ) || exit;

/** The prefix of every transient the enquiry writes. */
const AFOIDELI_ENQUIRY_STORE_PREFIX = 'afoideli_enq_';

/**
 * A transient's name: the prefix, the scope's letter and the keyed hash of what it counts.
 *
 * @param string $scope "a", "n", "s" or "t".
 * @param string $what  What it counts: an address's key, a network's, "site", a token.
 * @return string
 */
function afoideli_enquiry_store_name( $scope, $what ) {
	return AFOIDELI_ENQUIRY_STORE_PREFIX . $scope . '_' . substr( hash_hmac( 'sha256', $scope . ' ' . $what, afoideli_enquiry_key( 'store-names' ) ), 0, 32 );
}

/**
 * Writes a transient of the enquiry: the one function of the theme that writes to the database (tools/wp/db-test.mjs
 * names it).
 *
 * @param string $name    A name from afoideli_enquiry_store_name().
 * @param mixed  $value   The value: numbers only.
 * @param int    $seconds How long it lives, at least a second.
 */
function afoideli_enquiry_store_set( $name, $value, $seconds ) {
	if ( str_starts_with( $name, AFOIDELI_ENQUIRY_STORE_PREFIX ) ) {
		set_transient( $name, $value, max( 1, (int) $seconds ) );
	}
}

/**
 * Runs `$work` while holding the enquiry's lock, and returns what it returns. Without a lock file (a temporary folder
 * that cannot be written), the work runs unlocked.
 *
 * @param callable $work The step.
 * @return mixed
 */
function afoideli_enquiry_locked( $work ) {
	// One lock per WordPress installation of this server (installations may share the temporary folder).
	$file = trailingslashit( get_temp_dir() ) . 'afoideli-enquiry-' . substr( hash( 'sha256', ABSPATH ), 0, 16 ) . '.lock';
	// The lock file may not be creatable here (a read-only temporary folder): then the work runs unlocked, quietly.
	$handle = @fopen( $file, 'c' ); // phpcs:ignore WordPress.PHP.NoSilencedErrors.Discouraged, WordPress.WP.AlternativeFunctions.file_system_operations_fopen
	$locked = false !== $handle && flock( $handle, LOCK_EX );
	try {
		return $work();
	} finally {
		if ( false !== $handle ) {
			if ( $locked ) {
				flock( $handle, LOCK_UN );
			}
			fclose( $handle ); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_fclose
		}
	}
}
