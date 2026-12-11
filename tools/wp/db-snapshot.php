<?php
/**
 * Test harness only: what the test WordPress's database holds, for tools/wp/db-test.mjs.
 *
 *   php tools/wp/db-snapshot.php <wp-dir> snapshot        JSON: every option's name and a hash of its value, rows per table
 *   php tools/wp/db-snapshot.php <wp-dir> drop-rewrite    deletes the rewrite_rules option (as if never generated)
 *   php tools/wp/db-snapshot.php <wp-dir> rewrite         prints whether rewrite_rules exists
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

switch ( $argv[2] ?? 'snapshot' ) {
	case 'drop-rewrite':
		$wpdb->delete( $wpdb->options, array( 'option_name' => 'rewrite_rules' ) );
		wp_cache_flush();
		echo "rewrite_rules deleted\n";
		break;
	case 'rewrite':
		$value = $wpdb->get_var( $wpdb->prepare( "SELECT option_value FROM {$wpdb->options} WHERE option_name = %s", 'rewrite_rules' ) );
		echo null === $value ? "absent\n" : ( '' === $value ? "empty\n" : 'present (' . strlen( $value ) . " bytes)\n" );
		break;
	default:
		$options = array();
		foreach ( $wpdb->get_results( "SELECT option_name, option_value FROM {$wpdb->options}" ) as $row ) {
			$options[ $row->option_name ] = md5( $row->option_value );
		}
		$tables = array();
		foreach ( $wpdb->tables() as $table ) {
			$tables[ $table ] = (int) $wpdb->get_var( "SELECT COUNT(*) FROM {$table}" ); // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
		}
		echo wp_json_encode( array( 'options' => $options, 'tables' => $tables ) ), "\n";
}
