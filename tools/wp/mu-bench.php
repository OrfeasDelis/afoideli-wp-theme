<?php
/**
 * Test harness only (copied into the test WordPress's mu-plugins by tools/wp/setup.mjs, never part of the theme):
 * for a request that carries the header "X-Afoideli-Bench: 1", appends its peak memory and its time to
 * .work/wp-bench.log as one JSON line.
 *
 * @package afoideli
 */

if ( isset( $_SERVER['HTTP_X_AFOIDELI_BENCH'] ) && defined( 'AFD_BENCH_LOG' ) ) {
	register_shutdown_function(
		static function () {
			$line = array(
				'uri'    => $_SERVER['REQUEST_URI'] ?? '',
				'status' => http_response_code(),
				'peak'   => memory_get_peak_usage(),
				'real'   => memory_get_peak_usage( true ),
				'ms'     => round( ( microtime( true ) - $_SERVER['REQUEST_TIME_FLOAT'] ) * 1000, 2 ),
			);
			file_put_contents( AFD_BENCH_LOG, json_encode( $line ) . "\n", FILE_APPEND | LOCK_EX );
		}
	);
}
