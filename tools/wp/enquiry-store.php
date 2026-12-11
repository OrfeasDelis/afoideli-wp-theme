<?php
/**
 * Test harness only: what the enquiry keeps in the test WordPress (its transients, theme/afoideli/inc/enquiry/store.php),
 * for tools/wp/enquiry-test.mjs and the behaviour specs.
 *
 *   php tools/wp/enquiry-store.php <wp-dir> clear                       deletes every transient of the enquiry
 *   php tools/wp/enquiry-store.php <wp-dir> list                        JSON: every option row of them, name and value
 *   php tools/wp/enquiry-store.php <wp-dir> seed <set> <key> <i> <count> [<age ms>]
 *        sets window <i> of a set ("address", "network", "site") for a key (an address, a network's key, "site") to
 *        <count> hits, started <age> milliseconds ago, through the theme's own functions
 *   php tools/wp/enquiry-store.php <wp-dir> spend <token>               marks a token spent, as a sent message does
 *   php tools/wp/enquiry-store.php <wp-dir> key <label>                 the hex of a key the theme derives (form-token)
 *   php tools/wp/enquiry-store.php <wp-dir> save-to <value>             saves the field under Settings, General as wp-admin
 *        does (the theme's registered sanitizing), JSON: the value kept and the settings errors
 *   php tools/wp/enquiry-store.php <wp-dir> raw-to <value>              writes the option as it is (no sanitizing), "" deletes it
 *   php tools/wp/enquiry-store.php <wp-dir> recipients                  JSON: afoideli_enquiry_recipients()
 *   php tools/wp/enquiry-store.php <wp-dir> get <option>                an option's value
 *   php tools/wp/enquiry-store.php <wp-dir> address <remote> <forwarded> the client address the theme counts, without the
 *        harness's filter (tools/wp/mu-mail.php): REMOTE_ADDR and X-Forwarded-For as given
 *   php tools/wp/enquiry-store.php <wp-dir> proxy <json>                the proxy notice's answer for a request (server, home,
 *        environment, hooked): JSON { sign, notice: the HTML it prints }
 *   php tools/wp/enquiry-store.php <wp-dir> make-lock                   JSON: the lock made with umask 0; its modes, the umask after.
 *   php tools/wp/enquiry-store.php <wp-dir> lock                        JSON: where the enquiry's lock is kept, whether it can
 *        be (the administrators' notice), and the path the theme's first version used in the temporary folder
 *
 * @package afoideli
 */

if ( PHP_SAPI !== 'cli' ) {
	exit( 1 );
}
$_SERVER['HTTP_HOST']   = 'localhost';
$_SERVER['REQUEST_URI'] = '/';
require rtrim( $argv[1], '/' ) . '/wp-load.php';
global $wpdb;

$afd_like = $wpdb->esc_like( '_transient_' . AFOIDELI_ENQUIRY_STORE_PREFIX ) . '%';
$afd_out  = $wpdb->esc_like( '_transient_timeout_' . AFOIDELI_ENQUIRY_STORE_PREFIX ) . '%';
switch ( $argv[2] ?? '' ) {
	case 'clear':
		$names = $wpdb->get_col( $wpdb->prepare( "SELECT option_name FROM {$wpdb->options} WHERE option_name LIKE %s OR option_name LIKE %s", $afd_like, $afd_out ) );
		foreach ( $names as $name ) {
			delete_option( $name );
		}
		echo count( $names ), "\n";
		break;
	case 'list':
		$rows = $wpdb->get_results( $wpdb->prepare( "SELECT option_name, option_value, autoload FROM {$wpdb->options} WHERE option_name LIKE %s OR option_name LIKE %s ORDER BY option_name", $afd_like, $afd_out ), ARRAY_A );
		echo wp_json_encode( $rows ), "\n";
		break;
	case 'seed':
		list( , , , $set, $key, $index, $count ) = $argv;
		$age     = isset( $argv[7] ) ? (int) $argv[7] : 0;
		$now     = afoideli_enquiry_now();
		$windows = afoideli_enquiry_windows( $set, $key );
		$windows[ (int) $index ] = array( $now - $age, (int) $count );
		foreach ( $windows as $position => $window ) {
			if ( null === $window ) {
				$windows[ $position ] = array( $now, 0 );
			}
		}
		afoideli_enquiry_store_set( afoideli_enquiry_store_name( AFOIDELI_ENQUIRY_SCOPES[ $set ], $key ), $windows, 86400 );
		echo wp_json_encode( $windows ), "\n";
		break;
	case 'spend':
		echo afoideli_enquiry_take_token( $argv[3] ) ? "spent\n" : "already spent\n";
		break;
	case 'key':
		echo bin2hex( afoideli_enquiry_key( $argv[3] ) ), "\n";
		break;
	case 'save-to':
		require_once ABSPATH . 'wp-admin/includes/template.php';
		afoideli_enquiry_settings();
		update_option( 'afoideli_enquiry_to', $argv[3] );
		echo wp_json_encode(
			array(
				'value'  => get_option( 'afoideli_enquiry_to', null ),
				'errors' => array_column( get_settings_errors( 'afoideli_enquiry_to' ), 'message' ),
			)
		), "\n";
		break;
	case 'raw-to':
		if ( '' === $argv[3] ) {
			delete_option( 'afoideli_enquiry_to' );
		} else {
			update_option( 'afoideli_enquiry_to', $argv[3], false );
		}
		echo wp_json_encode( get_option( 'afoideli_enquiry_to', null ) ), "\n";
		break;
	case 'recipients':
		echo wp_json_encode( afoideli_enquiry_recipients() ), "\n";
		break;
	case 'get':
		echo wp_json_encode( get_option( $argv[3], null ) ), "\n";
		break;
	case 'proxy':
		$case = json_decode( $argv[3], true );
		$sign = afoideli_enquiry_proxy_sign( $case['server'], $case['home'], $case['environment'], $case['hooked'] );
		ob_start();
		if ( null !== $sign ) {
			afoideli_enquiry_proxy_notice_print( $sign );
		}
		echo wp_json_encode(
			array(
				'sign'   => $sign,
				'notice' => ob_get_clean(),
			)
		), "\n";
		break;
	case 'lock':
		echo wp_json_encode(
			array(
				'place'   => afoideli_enquiry_lock_place(),
				'problem' => afoideli_enquiry_lock_problem(),
				'old'     => trailingslashit( get_temp_dir() ) . 'afoideli-enquiry-' . substr( hash( 'sha256', ABSPATH ), 0, 16 ) . '.lock',
			)
		), "\n";
		break;
	case 'make-lock':
		// The lock made by a process whose umask is 0, the most open a host may set: what it is made with is read by
		// the test from strace; here, the modes it ends with and the umask given back.
		umask( 0 );
		$handle = afoideli_enquiry_lock_file();
		$place  = afoideli_enquiry_lock_place();
		clearstatcache();
		echo wp_json_encode(
			array(
				'made'   => is_resource( $handle ),
				'umask'  => umask(),
				'folder' => file_exists( $place['folder'] ) ? decoct( fileperms( $place['folder'] ) & 0777 ) : null,
				'file'   => file_exists( $place['folder'] . '/lock' ) ? decoct( fileperms( $place['folder'] . '/lock' ) & 0777 ) : null,
			)
		), "\n";
		break;
	case 'address':
		remove_all_filters( 'afoideli_enquiry_client_address' );
		$_SERVER['REMOTE_ADDR']          = $argv[3];
		$_SERVER['HTTP_X_FORWARDED_FOR'] = $argv[4];
		echo afoideli_enquiry_client_address(), "\n";
		break;
	default:
		fwrite( STDERR, "usage: php enquiry-store.php <wp-dir> clear|list|seed|spend|key\n" );
		exit( 2 );
}
