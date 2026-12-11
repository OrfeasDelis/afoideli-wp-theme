<?php
/**
 * What happens to an enquiry, from the form's data to the owner's inbox, in the order of the Node site's
 * lib/mail/enquiry.ts (handleEnquiry). By the owner's decision nothing is kept, and the visitor is told the truth:
 *   1. the client address's limits (every request counts, refused or not), and whether its network has room for another
 *      message (looked at, not counted);
 *   2. the data read with the form's rules (inc/enquiry/rules.php): a request the form does not make is refused whole;
 *   3. the honeypot, which only a script fills in, and the token's shape;
 *   4. the fields: a broken rule goes back to the form, which says how to fix it, before the time is looked at (the
 *      visitor's address also as WordPress's mail takes it: afoideli_enquiry_mail_takes());
 *   4a. the time the token dates the form at: too soon, or too old (then a new token);
 *   5. the page and each attached item looked up in the site's content as the pack holds it (inc/enquiry/site.php): the
 *      email writes only the words and addresses the site gives them; a page the site does not serve is refused, an item
 *      that names no record is answered with a notice that says so;
 *   6. without a valid address to send to, nothing is sent, and the form says so;
 *   7. the network's and the site's limits on messages sent, then the token, which sends one message: a message is
 *      counted only once it passes every check, and a window with no room spends no token (under the lock);
 *   8. one email, sent with wp_mail(); "sent" only when wp_mail() returned true.
 * The answer is lib/mail/result.ts's, without the visitor's entries: where the site's answer carries them (`values`, so
 * that a page drawn without scripts keeps them), this one says `entered: true`, and the form's script takes them from the
 * form it sent. Nothing is written to a log.
 *
 * @package afoideli
 */

defined( 'ABSPATH' ) || exit;

/**
 * A request as read, with the visitor's address also checked as WordPress's mail checks it. wp_mail() hands the Reply-To
 * address to PHPMailer, which checks it with is_email(): an address the site's rule takes that is_email() refuses (one
 * shorter than six characters, such as a@b.c, or one that a plugin's is_email filter refuses) could not stand in the
 * email, so the form is told to correct it, as it is told of an address the site's rule refuses. The Node site sends
 * such an address.
 *
 * @param array $read afoideli_enquiry_read()'s answer, ok or invalid.
 * @return array The same, or invalid with the email's problem among the others in the form's order.
 */
function afoideli_enquiry_mail_takes( $read ) {
	$email    = 'ok' === $read['kind'] ? $read['request']['email'] : $read['values']['email'];
	$problems = 'invalid' === $read['kind'] ? $read['problems'] : array();
	if ( in_array( 'email', array_column( $problems, 'field' ), true ) || false !== is_email( $email ) ) {
		return $read;
	}
	$problems[] = array(
		'field'   => 'email',
		'problem' => 'email',
	);
	$order = array_flip( AFOIDELI_ENQUIRY_FIELDS );
	$keyed = array();
	foreach ( $problems as $index => $problem ) {
		$keyed[] = array( $order[ $problem['field'] ], $index, $problem );
	}
	sort( $keyed );
	return array(
		'kind'     => 'invalid',
		'problems' => array_column( $keyed, 2 ),
		'token'    => $read['token'],
		'trap'     => $read['trap'],
	);
}

/**
 * Handles one enquiry: the steps below; a request whose text a pattern cannot read (inc/enquiry/rules.php:
 * Afoideli_Enquiry_Unreadable, a PCRE error) refused whole, never passed; and one whose lock cannot be had or made
 * (inc/enquiry/store.php: Afoideli_Enquiry_Busy) answered busy, as when the site's window is full, with a new token
 * and the one it came with unspent.
 *
 * @param array  $pairs   The request's pairs, in order (afoideli_enquiry_parse_body()).
 * @param string $address The client address (afoideli_enquiry_client_address()).
 * @param int    $now     The milliseconds.
 * @return array { outcome, problems?, token?, sent?, entered? }
 */
function afoideli_enquiry_handle( $pairs, $address, $now ) {
	try {
		return afoideli_enquiry_steps( $pairs, $address, $now );
	} catch ( Afoideli_Enquiry_Unreadable $error ) {
		return array( 'outcome' => 'refused' );
	} catch ( Afoideli_Enquiry_Busy $error ) {
		return array(
			'outcome' => 'busy',
			'entered' => true,
			'token'   => afoideli_enquiry_issue_token( $now ),
		);
	}
}

/**
 * The steps of one enquiry, in the order of lib/mail/enquiry.ts.
 *
 * @param array  $pairs   The request's pairs, in order.
 * @param string $address The client address.
 * @param int    $now     The milliseconds.
 * @return array { outcome, problems?, token?, sent?, entered? }
 * @throws Afoideli_Enquiry_Unreadable When a pattern cannot read the request's text.
 */
function afoideli_enquiry_steps( $pairs, $address, $now ) {
	$entered = array( 'entered' => true );
	if ( ! afoideli_enquiry_from_address( $address, $now ) ) {
		return array( 'outcome' => 'limited' ) + $entered;
	}
	$site = afoideli_enquiry_site();
	if ( null === $site ) {
		// The pack has no lookup data: as on the Node site when content cannot be read, the request fails on its way.
		return array( 'outcome' => 'failed' );
	}
	$read = afoideli_enquiry_read( $pairs, array_map( 'strval', array_keys( $site['showrooms'] ) ), array_map( 'strval', array_keys( $site['categories']['el'] ) ) );
	if ( 'malformed' === $read['kind'] ) {
		return array( 'outcome' => 'refused' );
	}
	if ( '' !== $read['trap'] ) {
		return array( 'outcome' => 'refused' ) + $entered;
	}
	// A value that is no token at all is not the form's: refused, with no new token to send again with.
	if ( ! afoideli_enquiry_token_shaped( $read['token'] ) ) {
		return array( 'outcome' => 'refused' ) + $entered;
	}
	$read    = afoideli_enquiry_mail_takes( $read );
	$age     = afoideli_enquiry_check_token( $read['token'], $now );
	$renewed = 'expired' === $age ? array( 'token' => afoideli_enquiry_issue_token( $now ) ) : array();
	if ( 'invalid' === $read['kind'] ) {
		return array(
			'outcome'  => 'invalid',
			'problems' => $read['problems'],
		) + $entered + $renewed;
	}
	if ( 'early' === $age ) {
		return array( 'outcome' => 'early' ) + $entered;
	}
	if ( 'expired' === $age ) {
		return array( 'outcome' => 'expired' ) + $entered + $renewed;
	}
	$request = $read['request'];
	$page    = null === $request['page'] ? null : afoideli_enquiry_resolve( $request['page'] );
	// The form sends the address of the page it stands on: one the site does not serve is not the form's.
	if ( null !== $request['page'] && null === $page ) {
		return array( 'outcome' => 'refused' ) + $entered;
	}
	$items = afoideli_enquiry_attached( $request['items'], $page );
	if ( null === $items ) {
		return array( 'outcome' => 'unknownItem' ) + $entered;
	}
	$recipients = afoideli_enquiry_recipients()['to'];
	if ( null === $recipients ) {
		return array( 'outcome' => 'unconfigured' ) + $entered;
	}
	// The network's and the site's windows count a message about to be handed to the mail; one with no room is refused
	// before its token is taken, so the same form sends later. One message per token. Nothing waits from the first look
	// to the count.
	$spent = afoideli_enquiry_locked(
		static function () use ( $address, $now, $read ) {
			$full = afoideli_enquiry_full( $address, $now );
			if ( null !== $full ) {
				return $full;
			}
			if ( ! afoideli_enquiry_take_token( $read['token'] ) ) {
				return 'spent';
			}
			afoideli_enquiry_sending( $address, $now );
			return null;
		}
	);
	if ( 'network' === $spent ) {
		return array( 'outcome' => 'limited' ) + $entered;
	}
	if ( 'site' === $spent ) {
		return array(
			'outcome' => 'busy',
			'token'   => afoideli_enquiry_issue_token( $now ),
		) + $entered;
	}
	if ( 'spent' === $spent ) {
		return array(
			'outcome' => 'expired',
			'token'   => afoideli_enquiry_issue_token( $now ),
		) + $entered;
	}

	$mail_request          = $request;
	$mail_request['items'] = $items;
	$text                  = afoideli_enquiry_text( $mail_request, null === $page ? null : $page['href'], $site, afoideli_home(), $now );
	// MIME's canonical line breaks, as the Node site's message is written (lib/mail/message.ts); no pattern, so nothing
	// can fail into an empty text.
	$text = str_replace( "\n", "\r\n", str_replace( array( "\r\n", "\r" ), "\n", $text ) );
	if ( ! afoideli_enquiry_send( $recipients, afoideli_enquiry_subject( $request['type'], $site ), $text, $request['email'], $site ) ) {
		return array(
			'outcome' => 'failed',
			'token'   => afoideli_enquiry_issue_token( $now ),
		) + $entered;
	}
	return array(
		'outcome' => 'sent',
		'sent'    => array(
			'type'  => $request['type'],
			'items' => array_column( $items, 'label' ),
		),
		'token'   => afoideli_enquiry_issue_token( $now ),
	);
}
