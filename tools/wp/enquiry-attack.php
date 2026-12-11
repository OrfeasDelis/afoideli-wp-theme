<?php
/**
 * Test harness only: the review's attacks on the enquiry's rules (theme/afoideli/inc/enquiry/rules.php), run outside
 * WordPress so that tools/wp/enquiry-test.mjs can give PHP the settings of a host without PCRE's JIT, or with a small
 * backtracking limit (php -d pcre.jit=0 -d pcre.backtrack_limit=…). Prints one JSON answer: the time taken in
 * milliseconds and what the rules answered ("refused" when they threw Afoideli_Enquiry_Unreadable).
 *
 *   php tools/wp/enquiry-attack.php trim <hex code point> <count> <inner|edges|only>
 *   php tools/wp/enquiry-attack.php read <count>        five text fields, each "x", <count> spaces, "x" (the review's body)
 *   php tools/wp/enquiry-attack.php problem <field> <json value>
 *
 * @package afoideli
 */

if ( PHP_SAPI !== 'cli' ) {
	exit( 1 );
}
define( 'ABSPATH', __DIR__ . '/' );
$afd_theme = dirname( __DIR__, 2 ) . '/theme/afoideli';
require $afd_theme . '/inc/enquiry/rules.php';

/**
 * Runs a step, timed; an unreadable request is "refused".
 *
 * @param callable $step The step.
 */
function afd_timed( $step ) {
	$start = hrtime( true );
	try {
		$answer = $step();
	} catch ( Afoideli_Enquiry_Unreadable $error ) {
		$answer = 'refused';
	}
	echo json_encode(
		array(
			'ms'     => ( hrtime( true ) - $start ) / 1e6,
			'answer' => $answer,
			'jit'    => ini_get( 'pcre.jit' ),
			'limit'  => ini_get( 'pcre.backtrack_limit' ),
		)
	), "\n";
}

switch ( $argv[1] ?? '' ) {
	case 'trim':
		$char  = mb_chr( hexdec( $argv[2] ), 'UTF-8' );
		$count = (int) $argv[3];
		$text  = array(
			'inner' => 'x' . str_repeat( $char, $count ) . 'x',
			'edges' => str_repeat( $char, $count ) . 'x' . str_repeat( $char, $count ),
			'only'  => str_repeat( $char, $count ),
		)[ $argv[4] ];
		afd_timed(
			static function () use ( $text ) {
				return strlen( afoideli_enquiry_js_trim( $text ) );
			}
		);
		break;
	case 'read':
		$site   = json_decode( file_get_contents( $afd_theme . '/data/enquiry.json' ), true );
		$filler = 'x' . str_repeat( ' ', (int) $argv[2] ) . 'x';
		$pairs  = array( array( 'type', 'info' ), array( 'showroom', 'any' ), array( 'role', 'homeowner' ) );
		foreach ( array( 'name', 'email', 'phone', 'area', 'message' ) as $field ) {
			$pairs[] = array( $field, $filler );
		}
		$pairs[] = array( 'consent', 'on' );
		$pairs[] = array( 'page', '/contact' );
		$pairs[] = array( 'lang', 'el' );
		$pairs[] = array( 'token', '' );
		$pairs[] = array( 'website', '' );
		afd_timed(
			static function () use ( $pairs, $site ) {
				$read = afoideli_enquiry_read( $pairs, array_keys( $site['showrooms'] ), array_keys( $site['categories']['el'] ) );
				return 'invalid' === $read['kind'] ? array_column( $read['problems'], 'problem', 'field' ) : $read['kind'];
			}
		);
		break;
	case 'problem':
		$field = $argv[2];
		$value = json_decode( $argv[3] );
		afd_timed(
			static function () use ( $field, $value ) {
				return afoideli_enquiry_text_problem( $field, $value );
			}
		);
		break;
	default:
		fwrite( STDERR, "usage: php enquiry-attack.php trim|read|problem …\n" );
		exit( 2 );
}
