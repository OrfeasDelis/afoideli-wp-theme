<?php
/**
 * Test harness only: runs the theme's enquiry rules (theme/afoideli/inc/enquiry/rules.php, token.php, limits.php and
 * the text of mail.php) on the inputs tools/wp/enquiry-rules-test.mjs gives, outside WordPress, and prints the answers
 * as JSON for the test to compare with the site's own TypeScript.
 *
 *   php tools/wp/enquiry-rules.php <task.json>
 *
 * The task: { "points": true } (every code point's problem in a name and a message, and whether JavaScript trims it or
 * calls it a format character), or { "cases": [ { "fn": "…", "args": [ … ] }, … ] }.
 *
 * @package afoideli
 */

if ( PHP_SAPI !== 'cli' ) {
	exit( 1 );
}
define( 'ABSPATH', __DIR__ . '/' );
$afd_theme = dirname( __DIR__, 2 ) . '/theme/afoideli';
require $afd_theme . '/inc/enquiry/rules.php';
require $afd_theme . '/inc/enquiry/token.php';
require $afd_theme . '/inc/enquiry/limits.php';
require $afd_theme . '/inc/enquiry/mail.php';

/**
 * The pack's messages (what inc/pack.php's afoideli_messages() reads in WordPress).
 *
 * @param string $lang "el" or "en".
 * @return array|null
 */
function afoideli_messages( $lang ) {
	global $afd_theme;
	return json_decode( file_get_contents( $afd_theme . '/data/messages-' . $lang . '.json' ), true );
}

$afd_task = json_decode( file_get_contents( $argv[1] ), true );
$afd_site = json_decode( file_get_contents( $afd_theme . '/data/enquiry.json' ), true );

if ( ! empty( $afd_task['points'] ) ) {
	$codes = array(
		null         => 'n',
		'required'   => 'r',
		'long'       => 'l',
		'characters' => 'c',
		'email'      => 'e',
	);
	$out   = array(
		'name'    => '',
		'message' => '',
		'trim'    => array(),
		'format'  => array(),
	);
	for ( $point = 0; $point <= 0x10FFFF; ++$point ) {
		if ( $point >= 0xD800 && $point <= 0xDFFF ) {
			continue;
		}
		$char            = mb_chr( $point, 'UTF-8' );
		$out['name']    .= $codes[ afoideli_enquiry_text_problem( 'name', 'a' . $char . 'b' ) ];
		$out['message'] .= $codes[ afoideli_enquiry_text_problem( 'message', 'a' . $char . 'b' ) ];
		if ( '' === afoideli_enquiry_js_trim( $char ) ) {
			$out['trim'][] = $point;
		}
		if ( 1 === preg_match( '/[' . AFOIDELI_ENQUIRY_CF . ']/u', $char ) ) {
			$out['format'][] = $point;
		}
	}
	echo json_encode( $out );
	exit( 0 );
}

$afd_answers = array();
foreach ( $afd_task['cases'] as $afd_case ) {
	$args = $afd_case['args'];
	switch ( $afd_case['fn'] ) {
		case 'textProblem':
			$answer = afoideli_enquiry_text_problem( $args[0], $args[1] );
			break;
		case 'isEmailAddress':
			$answer = afoideli_enquiry_is_email( $args[0] );
			break;
		case 'hasUnsendableCharacter':
			$answer = afoideli_enquiry_has_unsendable( $args[0], $args[1] );
			break;
		case 'isSitePath':
			$answer = afoideli_enquiry_is_site_path( $args[0] );
			break;
		case 'isItemPath':
			$answer = afoideli_enquiry_is_item_path( $args[0] );
			break;
		case 'length':
			$answer = afoideli_enquiry_length( $args[0] );
			break;
		case 'recipients':
			$answer = afoideli_enquiry_parse_recipients( $args[0] );
			break;
		case 'address':
			$normal = afoideli_enquiry_normalize_address( $args[0] );
			$normal = null === $normal ? 'unknown' : $normal;
			$answer = array( $normal, afoideli_enquiry_limit_key( $normal ), afoideli_enquiry_network_key( $normal ) );
			break;
		case 'body':
			$answer = afoideli_enquiry_parse_body( $args[0] );
			break;
		case 'read':
			$answer = afoideli_enquiry_read( $args[0], $args[1], $args[2] );
			break;
		case 'issue':
			$answer = afoideli_enquiry_issue_token( $args[0], hex2bin( $args[1] ) );
			break;
		case 'check':
			$answer = array( afoideli_enquiry_token_shaped( $args[0] ), afoideli_enquiry_check_token( $args[0], $args[1], hex2bin( $args[2] ) ) );
			break;
		case 'text':
			$answer = array( afoideli_enquiry_subject( $args[0]['type'], $afd_site ), afoideli_enquiry_text( $args[0], $args[1], $afd_site, $args[2], $args[3] ) );
			break;
		case 'constants':
			$answer = array(
				'types'      => AFOIDELI_ENQUIRY_TYPES,
				'roles'      => AFOIDELI_ENQUIRY_ROLES,
				'any'        => AFOIDELI_ENQUIRY_ANY_SHOWROOM,
				'carried'    => AFOIDELI_ENQUIRY_CARRIED,
				'fields'     => AFOIDELI_ENQUIRY_FIELDS,
				'textFields' => AFOIDELI_ENQUIRY_TEXT_FIELDS,
				'limits'     => AFOIDELI_ENQUIRY_FIELD_LIMITS,
				'attachment' => AFOIDELI_ENQUIRY_ATTACHMENTS,
				'minFill'    => AFOIDELI_ENQUIRY_MIN_FILL_MS,
				'maxAge'     => AFOIDELI_ENQUIRY_MAX_FORM_AGE_MS,
				'windows'    => AFOIDELI_ENQUIRY_LIMITS,
				'recipients' => AFOIDELI_ENQUIRY_MAX_RECIPIENTS,
			);
			break;
		default:
			$answer = array( 'error' => 'no such function' );
	}
	$afd_answers[] = $answer;
}
echo json_encode( $afd_answers, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE );
