<?php
/**
 * The enquiry form posted without scripts. The pack's form is the Node site's markup: without scripts the browser posts
 * it (multipart, method POST) to the page's own address at #enquiry, where the Node server would answer from its action.
 * In WordPress the form sends only through its script and the REST route (inc/enquiry/rest.php), because the token that
 * dates a form must be fresh and a page may come from a cache. So a form posted without scripts is never sent, and never
 * silently: the page that answers is the page itself, opened at its form, whose notice says that the enquiry was not
 * sent («Δεν μπορέσαμε να το στείλουμε από αυτή τη φόρμα.», the site's refused answer) and gives each showroom's phones and
 * the email address, as ResultNotice draws a refusal. Nothing of the request is read beyond the two field names that say
 * it is the form's, nothing is kept, sent or repeated in the page, and the answer is not cached.
 *
 * @package afoideli
 */

defined( 'ABSPATH' ) || exit;

/**
 * The notice a refused enquiry shows (ResultNotice, outcome "refused"), in the page's language: the error notice with
 * its alert icon, the title of a request not sent, the refusal, then the ways to reach the business from the shell's
 * EnquirySiteProvider (each showroom's phones and the email address). Every word escaped.
 *
 * @param string $lang "el" or "en".
 * @return string|null Null when the words or the contacts cannot be read.
 */
function afoideli_enquiry_refused_notice( $lang ) {
	$messages = afoideli_messages( $lang );
	$shell    = afoideli_shell( $lang );
	$words    = is_array( $messages ) && isset( $messages['site']['enquiry'] ) ? $messages['site']['enquiry'] : null;
	$form     = is_array( $messages ) && isset( $messages['tpl']['enquiryForm'] ) ? $messages['tpl']['enquiryForm'] : null;
	$contacts = is_array( $shell ) && isset( $shell['EnquirySiteProvider']['value']['contacts'] ) ? $shell['EnquirySiteProvider']['value']['contacts'] : null;
	if ( ! is_array( $words ) || ! isset( $words['notSentTitle'], $words['refused'], $words['contactUs'] ) || ! is_array( $form ) || ! isset( $form['email'], $form['submit'] ) ) {
		return null;
	}
	$alert = '<svg class="ad-icon" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M10 2.75 18 16.75H2z"></path><path d="M10 8v4M10 14.25v.5"></path></svg>';
	$html  = '<div class="ad-notice ad-notice--error" role="status" tabindex="-1">' . $alert . '<div><p class="ad-notice__title">' . esc_html( $words['notSentTitle'] ) . '</p><p>' . esc_html( str_replace( '{submit}', $form['submit'], $words['refused'] ) ) . '</p>';
	if ( is_array( $contacts ) ) {
		$html .= '<p>' . esc_html( $words['contactUs'] ) . '</p><ul class="site-enquiry__contacts">';
		foreach ( isset( $contacts['showrooms'] ) && is_array( $contacts['showrooms'] ) ? $contacts['showrooms'] : array() as $room ) {
			if ( ! is_array( $room ) || ! isset( $room['showroom'], $room['phones'] ) || ! is_array( $room['phones'] ) ) {
				continue;
			}
			$html .= '<li>' . esc_html( $room['showroom'] . ': ' );
			foreach ( array_values( $room['phones'] ) as $index => $phone ) {
				$html .= '<span>' . ( $index > 0 ? ', ' : '' ) . '<a class="ad-link ad-tech" href="' . esc_url( (string) ( $phone['href'] ?? '' ), array( 'tel' ) ) . '">' . esc_html( (string) ( $phone['label'] ?? '' ) ) . '</a></span>';
			}
			$html .= '</li>';
		}
		if ( isset( $contacts['email']['href'], $contacts['email']['label'] ) ) {
			$html .= '<li>' . esc_html( $form['email'] . ': ' ) . '<a class="ad-link" href="' . esc_url( (string) $contacts['email']['href'], array( 'mailto' ) ) . '">' . esc_html( (string) $contacts['email']['label'] ) . '</a></li>';
		}
		$html .= '</ul>';
	}
	return $html . '</div></div>';
}

/**
 * On a pack page posted to by its enquiry form without scripts: the page as it is, its form's result notice the
 * refusal above, shown, and no cache. Runs once the router has made the page the request's (the action wp).
 */
function afoideli_enquiry_without_scripts() {
	if ( 'pack' !== afoideli_page_kind() || 'POST' !== afoideli_request_method() ) {
		return;
	}
	// Only the presence of two of the form's own fields is read, to tell the form's post from another. No nonce: nothing
	// is done with the data.
	if ( ! isset( $_POST['lang'], $_POST['token'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification.Missing
		return;
	}
	$record = afoideli_page();
	if ( null === $record || ! str_contains( $record['main'], 'data-afd-form="enquiry"' ) ) {
		return;
	}
	// The form's result notice, hidden in the pack, is the form's last child: from it to </form>.
	$form  = strpos( $record['main'], 'data-afd-form="enquiry"' );
	$end   = strpos( $record['main'], '</form>', $form );
	$start = false === $end ? false : strrpos( substr( $record['main'], 0, $end ), '<div class="ad-notice ad-notice--error" role="status" hidden="">' );
	$html  = afoideli_enquiry_refused_notice( $record['lang'] );
	if ( false === $start || $start < $form || null === $html ) {
		return;
	}
	$record['main'] = substr( $record['main'], 0, $start ) . $html . substr( $record['main'], $end );
	afoideli_route_state( array( 'page' => $record ) );
	nocache_headers();
}
add_action( 'wp', 'afoideli_enquiry_without_scripts', 5 );
