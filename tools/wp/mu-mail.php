<?php
/**
 * Test harness only (copied into the test WordPress's mu-plugins by tools/wp/setup.mjs, never part of the theme).
 *
 * - wp_mail() never sends from the test WordPress: PHPMailer builds each message as it would send it (WordPress's own
 *   WP_PHPMailer, with WordPress's validator), and instead of handing it to mail() the whole message, headers and body,
 *   is written to AFD_MAIL_DIR as <time>-<pid>.eml, and wp_mail() answers true. While AFD_MAIL_DIR/fail exists, every
 *   message is refused instead (PHPMailer's exception: wp_mail() answers false), as a mail server that refuses would be.
 * - WordPress's own sender address is wordpress@<the site's host>, which on a host without a dot (localhost) is not an
 *   address PHPMailer takes: here it is the address WordPress gives a site at example.test, so that mail can be built.
 * - The enquiry's limits count requests by the client address (the theme's afoideli_enquiry_client_address filter):
 *   here the last entry of X-Forwarded-For, as a reverse proxy in front of a site would write it, so that each test can
 *   come from an address of its own. A live site trusts such a header only from its own proxy.
 *
 * @package afoideli
 */

if ( ! defined( 'AFD_MAIL_DIR' ) ) {
	return;
}

/**
 * Makes WordPress's mailer the catching one, before wp_mail() creates its own.
 */
function afd_test_mailer() {
	require_once ABSPATH . WPINC . '/PHPMailer/PHPMailer.php';
	require_once ABSPATH . WPINC . '/PHPMailer/SMTP.php';
	require_once ABSPATH . WPINC . '/PHPMailer/Exception.php';
	require_once ABSPATH . WPINC . '/class-wp-phpmailer.php';
	require_once __DIR__ . '/afoideli-mail/class-afd-test-mailer.php';
	$GLOBALS['phpmailer'] = new Afd_Test_Mailer( true );
	// As wp_mail() sets it when it creates its mailer.
	$GLOBALS['phpmailer']::$validator = static function ( $email ) {
		return (bool) is_email( $email );
	};
}
add_action( 'init', 'afd_test_mailer', 0 );

add_filter(
	'wp_mail_from',
	static function () {
		return 'wordpress@example.test';
	},
	1
);

add_filter(
	'afoideli_enquiry_client_address',
	static function ( $address ) {
		if ( empty( $_SERVER['HTTP_X_FORWARDED_FOR'] ) ) {
			return $address;
		}
		$entries = explode( ',', (string) $_SERVER['HTTP_X_FORWARDED_FOR'] );
		return trim( (string) end( $entries ) );
	}
);
