<?php
/**
 * Test harness only (copied into the test WordPress's mu-plugins by tools/wp/setup.mjs, never part of the theme).
 *
 * - "X-Afoideli-Bench: 1": appends the request's peak memory and time to .work/wp-bench.log as one JSON line.
 * - "X-Afoideli-Queries: 1": records the database queries made after the mu-plugins load (SAVEQUERIES) and appends
 *   their number and the ones that read the posts table to the same log.
 *
 * @package afoideli
 */

if ( isset( $_SERVER['HTTP_X_AFOIDELI_QUERIES'] ) && ! defined( 'SAVEQUERIES' ) ) {
	define( 'SAVEQUERIES', true );
}
if ( ( isset( $_SERVER['HTTP_X_AFOIDELI_BENCH'] ) || isset( $_SERVER['HTTP_X_AFOIDELI_QUERIES'] ) ) && defined( 'AFD_BENCH_LOG' ) ) {
	register_shutdown_function(
		static function () {
			global $wpdb;
			$line = array(
				'uri'    => $_SERVER['REQUEST_URI'] ?? '',
				'status' => http_response_code(),
				'peak'   => memory_get_peak_usage(),
				'real'   => memory_get_peak_usage( true ),
				'ms'     => round( ( microtime( true ) - $_SERVER['REQUEST_TIME_FLOAT'] ) * 1000, 2 ),
			);
			if ( isset( $_SERVER['HTTP_X_AFOIDELI_QUERIES'] ) && isset( $wpdb->queries ) ) {
				$line['queries'] = count( $wpdb->queries );
				$line['posts']   = array_values(
					array_map(
						static function ( $query ) {
							return substr( preg_replace( '/\s+/', ' ', $query[0] ), 0, 160 );
						},
						array_filter(
							$wpdb->queries,
							static function ( $query ) use ( $wpdb ) {
								return str_contains( $query[0], $wpdb->posts );
							}
						)
					)
				);
			}
			file_put_contents( AFD_BENCH_LOG, json_encode( $line ) . "\n", FILE_APPEND | LOCK_EX );
		}
	);
}
