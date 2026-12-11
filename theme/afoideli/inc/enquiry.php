<?php
/**
 * The enquiry form, from the browser to the owner's inbox (SPEC 6.1). On the Node site every form is a Server Action:
 * an enquiry goes by email to the owner, and nothing is kept. Here the form's script (assets/js/enquiry-form.js) sends
 * it to a REST route of the theme's own, which does what the site's lib/mail/enquiry.ts does, in its order, and sends
 * the email with wp_mail(). The parts, in inc/enquiry/:
 *   - rules.php    the fields' rules and the reading of a request (lib/mail/rules.ts, request.ts);
 *   - token.php    the token that dates a form, and one message per token (form-token.ts);
 *   - store.php    the transients the limits and the spent tokens are kept in, and the lock;
 *   - limits.php   the client address and the three sets of windows (limits.ts, client-address.ts);
 *   - site.php     what the site's content gives an enquiry, from the pack (EnquirySite);
 *   - mail.php     the email's text and subject, where it goes, and wp_mail() (enquiry-mail.ts, message.ts);
 *   - handler.php  the order of the checks (handleEnquiry);
 *   - rest.php     the two routes and the checks before a field is read;
 *   - nojs.php     the form posted without scripts: never sent, and the page says so;
 *   - settings.php where the owner sets the addresses enquiries go to (Settings, General).
 * Nothing of this runs on a page view but the routes' addresses printed in the config block.
 *
 * @package afoideli
 */

defined( 'ABSPATH' ) || exit;

foreach ( array( 'rules', 'token', 'store', 'limits', 'site', 'mail', 'handler', 'rest', 'nojs', 'settings' ) as $afoideli_enquiry_part ) {
	require_once __DIR__ . '/enquiry/' . $afoideli_enquiry_part . '.php';
}
unset( $afoideli_enquiry_part );

/**
 * The routes' addresses in the config block (SPEC 6), as `enquiry: { send, token }`, on a page whose record holds the
 * enquiry form.
 *
 * @param array      $config The config the scripts read.
 * @param array|null $record The record printed.
 * @return array
 */
function afoideli_enquiry_config( $config, $record ) {
	if ( is_array( $record ) && isset( $record['islands'] ) && $record['islands'] instanceof \stdClass && isset( $record['islands']->LiveEnquiryForm ) ) {
		$config['enquiry'] = afoideli_enquiry_addresses();
	}
	return $config;
}
add_filter( 'afoideli_config', 'afoideli_enquiry_config', 10, 2 );
