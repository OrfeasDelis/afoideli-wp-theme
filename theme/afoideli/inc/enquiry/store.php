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
 * side by side, so each step that looks at a count and then changes it holds a lock (afoideli_enquiry_locked()), so
 * that parallel requests on one server cannot pass a limit together or send twice with one token. The lock is an empty
 * file, `lock`, in a folder of the theme's own that only the site's user can enter: `afoideli-enquiry-<16 hex>` (the hex
 * a keyed hash, so that no other account can guess the name and make it first) under WP_TEMP_DIR when it is defined,
 * else under the uploads folder. The folder is made 0700 and the file 0600. What keeps other accounts out is who owns
 * them: a folder or file at that place that is a link, of the wrong type or not owned by the site's user is never used,
 * while one that is the site's own but was opened up (a host's "fix permissions", a security plugin's hardening, a
 * restore, which set 755/644) is put back to 0700/0600 and used; one whose mode cannot be put back is not used. The
 * lock is taken without waiting
 * (LOCK_NB), again and again for 2.5 s at most; a request that cannot have it, or whose lock cannot be made, is answered
 * busy, as when the site's window is full: no step ever runs without the lock, and no request waits longer.
 *
 * A file lock rather than the database's (MySQL's GET_LOCK): it works the same on every database WordPress runs on
 * (SQLite has none), every step of it is tested here, and its name is no one else's to take, where GET_LOCK's names are
 * shared by every database of a MySQL server, which on shared hosting serves other customers. Several web servers
 * behind one site share the transients through the object cache but not the lock (SPEC 6.1).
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

/** How long a request tries for the lock, in all, before it is answered busy, in milliseconds. */
const AFOIDELI_ENQUIRY_LOCK_WAIT_MS = 2500;

/** The pause between two tries, in microseconds. */
const AFOIDELI_ENQUIRY_LOCK_STEP_US = 25000;

/**
 * The lock cannot be had (another request holds it for longer than a request waits) or cannot be made (the folder
 * is not the site's own, or cannot be written): the handler answers busy.
 */
class Afoideli_Enquiry_Busy extends RuntimeException {
}

/**
 * The folder the lock is kept in: `afoideli-enquiry-<16 hex>` under WP_TEMP_DIR when it is defined, else under the
 * uploads folder. Null when there is no local folder to keep it in.
 *
 * @return array{base: string, folder: string, uploads: bool}|null
 */
function afoideli_enquiry_lock_place() {
	$uploads = ! ( defined( 'WP_TEMP_DIR' ) && is_string( WP_TEMP_DIR ) && '' !== WP_TEMP_DIR );
	if ( $uploads ) {
		$dir  = wp_upload_dir( null, false );
		$base = is_array( $dir ) && isset( $dir['basedir'] ) && is_string( $dir['basedir'] ) ? $dir['basedir'] : '';
	} else {
		$base = WP_TEMP_DIR;
	}
	// A stream wrapper (an uploads folder kept on a remote store) has no flock.
	if ( '' === $base || str_contains( $base, '://' ) ) {
		return null;
	}
	$base = untrailingslashit( wp_normalize_path( $base ) );
	return array(
		'base'    => $base,
		'folder'  => $base . '/afoideli-enquiry-' . substr( bin2hex( afoideli_enquiry_key( 'lock-folder' ) ), 0, 16 ),
		'uploads' => $uploads,
	);
}

/**
 * The user this PHP process runs as: posix_geteuid(), or, without the posix extension, the owner of a file it makes.
 *
 * @param string $base A folder the process may write to.
 * @return int|null
 */
function afoideli_enquiry_euid( $base ) {
	static $euid = null;
	if ( null !== $euid ) {
		return $euid;
	}
	if ( function_exists( 'posix_geteuid' ) ) {
		$euid = posix_geteuid();
		return $euid;
	}
	$probe = @tempnam( $base, 'afoideli-' ); // phpcs:ignore WordPress.PHP.NoSilencedErrors.Discouraged
	if ( false === $probe ) {
		return null;
	}
	$owner = @fileowner( $probe ); // phpcs:ignore WordPress.PHP.NoSilencedErrors.Discouraged
	@unlink( $probe ); // phpcs:ignore WordPress.PHP.NoSilencedErrors.Discouraged, WordPress.WP.AlternativeFunctions.unlink_unlink
	$euid = false === $owner ? null : $owner;
	return $euid;
}

/**
 * Whether a path is the site's own: a folder (or a regular file), not a link, owned by the user PHP runs as. On Windows,
 * where the owner says nothing, only the type.
 *
 * @param string $path      The path.
 * @param bool   $directory Whether a folder is expected.
 * @param string $base      The base folder, for afoideli_enquiry_euid().
 * @return array|null The path's lstat() when it is the site's own, else null.
 */
function afoideli_enquiry_owned( $path, $directory, $base ) {
	clearstatcache( true, $path );
	$stat = @lstat( $path ); // phpcs:ignore WordPress.PHP.NoSilencedErrors.Discouraged
	if ( false === $stat ) {
		return null;
	}
	$type = $stat['mode'] & 0170000;
	if ( ( $directory ? 0040000 : 0100000 ) !== $type ) {
		return null;
	}
	if ( '\\' === DIRECTORY_SEPARATOR ) {
		return $stat;
	}
	return afoideli_enquiry_euid( $base ) === $stat['uid'] ? $stat : null;
}

/**
 * Whether a path is the site's own and private: owned (afoideli_enquiry_owned()) and open to no other user. A path that
 * is the site's own but open to others is put back to 0700 (a folder) or 0600 (a file) first; ownership is what keeps
 * other accounts out, a mode only something to put right. False when the chmod does not take.
 *
 * @param string $path      The path.
 * @param bool   $directory Whether a folder is expected.
 * @param string $base      The base folder, for afoideli_enquiry_euid().
 * @return bool
 */
function afoideli_enquiry_private( $path, $directory, $base ) {
	$stat = afoideli_enquiry_owned( $path, $directory, $base );
	if ( null === $stat ) {
		return false;
	}
	if ( '\\' === DIRECTORY_SEPARATOR || 0 === ( $stat['mode'] & 0077 ) ) {
		return true;
	}
	@chmod( $path, $directory ? 0700 : 0600 ); // phpcs:ignore WordPress.PHP.NoSilencedErrors.Discouraged, WordPress.WP.AlternativeFunctions.file_system_operations_chmod
	// Looked at again: still the same folder or file, still the site's, now closed.
	$again = afoideli_enquiry_owned( $path, $directory, $base );
	return null !== $again && $again['ino'] === $stat['ino'] && $again['dev'] === $stat['dev'] && 0 === ( $again['mode'] & 0077 );
}

/**
 * The lock file, open for reading, made when missing; null when it cannot be made or is not the site's own.
 *
 * @return resource|null
 */
function afoideli_enquiry_lock_file() {
	$place = afoideli_enquiry_lock_place();
	if ( null === $place ) {
		return null;
	}
	$folder = $place['folder'];
	if ( ! file_exists( $folder ) && ! is_link( $folder ) ) {
		// The uploads folder is made as WordPress makes it on a first upload; WP_TEMP_DIR is the owner's to make.
		if ( $place['uploads'] && ! is_dir( $place['base'] ) ) {
			wp_mkdir_p( $place['base'] );
		}
		if ( @mkdir( $folder, 0700 ) ) { // phpcs:ignore WordPress.PHP.NoSilencedErrors.Discouraged, WordPress.WP.AlternativeFunctions.file_system_operations_mkdir
			@chmod( $folder, 0700 ); // phpcs:ignore WordPress.PHP.NoSilencedErrors.Discouraged, WordPress.WP.AlternativeFunctions.file_system_operations_chmod
		}
	}
	if ( ! afoideli_enquiry_private( $folder, true, $place['base'] ) ) {
		return null;
	}
	// Inside a folder that only the site's user may enter, nothing can be put but by that user.
	$file = $folder . '/lock';
	if ( ! file_exists( $file ) && ! is_link( $file ) ) {
		$handle = @fopen( $file, 'x' ); // phpcs:ignore WordPress.PHP.NoSilencedErrors.Discouraged, WordPress.WP.AlternativeFunctions.file_system_operations_fopen
		if ( false !== $handle ) {
			@chmod( $file, 0600 ); // phpcs:ignore WordPress.PHP.NoSilencedErrors.Discouraged, WordPress.WP.AlternativeFunctions.file_system_operations_chmod
			if ( afoideli_enquiry_private( $file, false, $place['base'] ) ) {
				return $handle;
			}
			fclose( $handle ); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_fclose
			return null;
		}
	}
	if ( ! afoideli_enquiry_private( $file, false, $place['base'] ) ) {
		return null;
	}
	$handle = @fopen( $file, 'r' ); // phpcs:ignore WordPress.PHP.NoSilencedErrors.Discouraged, WordPress.WP.AlternativeFunctions.file_system_operations_fopen
	return false === $handle ? null : $handle;
}

/**
 * Whether the lock can be kept, for the administrators' notice, without making or changing anything: its folder, when it
 * exists, is the site's own, and so is its file; or the folder can still be made. A mode opened up is not a problem: the
 * next send puts it back.
 *
 * @return string|null Null when it can; else the folder it cannot be kept in.
 */
function afoideli_enquiry_lock_problem() {
	$place = afoideli_enquiry_lock_place();
	if ( null === $place ) {
		return '';
	}
	$folder = $place['folder'];
	if ( ! file_exists( $folder ) && ! is_link( $folder ) ) {
		$base = $place['base'];
		return ( $place['uploads'] && ! file_exists( $base ) ) || ( is_dir( $base ) && wp_is_writable( $base ) ) ? null : $folder;
	}
	$file = $folder . '/lock';
	$ok   = null !== afoideli_enquiry_owned( $folder, true, $place['base'] ) && ( ( ! file_exists( $file ) && ! is_link( $file ) ) || null !== afoideli_enquiry_owned( $file, false, $place['base'] ) );
	return $ok ? null : $folder;
}

/**
 * Runs `$work` while holding the enquiry's lock, and returns what it returns. The lock is tried without waiting, again
 * after a short pause, for AFOIDELI_ENQUIRY_LOCK_WAIT_MS at most; then, or when it cannot be made, Afoideli_Enquiry_Busy
 * is thrown and the step does not run.
 *
 * @param callable $work The step.
 * @return mixed
 * @throws Afoideli_Enquiry_Busy When the lock cannot be had or made.
 */
function afoideli_enquiry_locked( $work ) {
	$handle = afoideli_enquiry_lock_file();
	if ( null === $handle ) {
		throw new Afoideli_Enquiry_Busy( 'no lock' );
	}
	$deadline = hrtime( true ) + AFOIDELI_ENQUIRY_LOCK_WAIT_MS * 1000000;
	$blocked  = 0;
	while ( ! flock( $handle, LOCK_EX | LOCK_NB, $blocked ) ) {
		// A filesystem without locks answers at once, not "would block": nothing to wait for.
		if ( 1 !== $blocked || hrtime( true ) >= $deadline ) {
			fclose( $handle ); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_fclose
			throw new Afoideli_Enquiry_Busy( 'lock held' );
		}
		usleep( AFOIDELI_ENQUIRY_LOCK_STEP_US );
	}
	try {
		return $work();
	} finally {
		flock( $handle, LOCK_UN );
		fclose( $handle ); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_fclose
	}
}
