<?php
/**
 * The email an enquiry becomes (lib/mail/enquiry-mail.ts, lib/mail/message.ts), sent with wp_mail(): one plain-text
 * message in Greek, since the owner reads it, whatever language the visitor wrote in. The same lines in the same order as
 * the Node site writes them: the request type, the category, what it is about and the page's address, the choices and
 * the saved list's items, the showroom and who is asking, the visitor's name, email, phone, area and message exactly as
 * they were typed, the page's language, the consent sentence the visitor ticked, when it arrived, and where a reply goes.
 * Every word but the visitor's own comes from the site: the form's labels, request types and roles from the Greek
 * messages (data/messages-el.json), the email's own words and its date's format from data/enquiry.json, the items' and
 * the page's words and addresses from the lookup (inc/enquiry/site.php).
 *
 * The message goes to the owner's addresses only (afoideli_enquiry_recipients()), never to an address from the
 * request; the visitor's address stands in Reply-To and nowhere else in a header. The subject holds the site's words
 * only. The body travels as base64, as the Node site sends it, so no line of what the visitor typed can be read as a
 * header or end the message early. The sender is WordPress's own address (wp_mail_from) with the site's name for it.
 *
 * @package afoideli
 */

defined( 'ABSPATH' ) || exit;

/** The most addresses the owner may name (MAX_ENQUIRY_RECIPIENTS, lib/env.ts). */
const AFOIDELI_ENQUIRY_MAX_RECIPIENTS = 5;

/**
 * The form's Greek words, tpl.enquiryForm of messages-el.json.
 *
 * @return array
 */
function afoideli_enquiry_form_words() {
	$messages = afoideli_messages( 'el' );
	return is_array( $messages ) && isset( $messages['tpl']['enquiryForm'] ) && is_array( $messages['tpl']['enquiryForm'] ) ? $messages['tpl']['enquiryForm'] : array();
}

/**
 * A request type's Greek words (TYPE_WORDS).
 *
 * @param string $type A request type.
 * @return string
 */
function afoideli_enquiry_type_words( $type ) {
	$keys = array(
		'info'     => 'typeInfo',
		'samples'  => 'typeSamples',
		'project'  => 'typeProject',
		'showroom' => 'typeShowroom',
	);
	$form = afoideli_enquiry_form_words();
	return isset( $keys[ $type ], $form[ $keys[ $type ] ] ) ? (string) $form[ $keys[ $type ] ] : $type;
}

/**
 * The subject: the site's words and the request type, nothing the visitor typed (enquirySubject).
 *
 * @param string $type A request type.
 * @param array  $site afoideli_enquiry_site().
 * @return string
 */
function afoideli_enquiry_subject( $type, $site ) {
	return $site['mail']['words']['subject'] . ': ' . afoideli_enquiry_type_words( $type );
}

/**
 * When the enquiry arrived, as the Node site writes it (receivedAt): the date in Greek and the time in 24 hours, in
 * Athens, from the parts and month names the exporter read from the site's Intl format, then «(ώρα Ελλάδας)».
 *
 * @param int   $now  The milliseconds.
 * @param array $site afoideli_enquiry_site().
 * @return string
 */
function afoideli_enquiry_received_at( $now, $site ) {
	$date   = ( new DateTimeImmutable( '@' . intdiv( $now, 1000 ) ) )->setTimezone( new DateTimeZone( 'Europe/Athens' ) );
	$values = array(
		'day'    => (int) $date->format( 'j' ),
		'year'   => (int) $date->format( 'Y' ),
		'hour'   => (int) $date->format( 'G' ),
		'minute' => (int) $date->format( 'i' ),
	);
	$text   = '';
	foreach ( $site['mail']['date']['parts'] as $part ) {
		if ( isset( $part['literal'] ) ) {
			$text .= $part['literal'];
		} elseif ( 'month' === ( $part['field'] ?? '' ) ) {
			$text .= (string) ( $site['mail']['date']['months'][ (int) $date->format( 'n' ) - 1 ] ?? '' );
		} elseif ( isset( $part['field'], $values[ $part['field'] ] ) ) {
			$text .= str_pad( (string) $values[ $part['field'] ], max( 1, (int) ( $part['digits'] ?? 1 ) ), '0', STR_PAD_LEFT );
		}
	}
	return $text . ' (' . $site['mail']['words']['athens'] . ')';
}

/**
 * The email's text (enquiryText): every line ends in a newline; the message keeps its own line breaks.
 *
 * @param array       $request The request (afoideli_enquiry_read()'s), its items named (afoideli_enquiry_attached()).
 * @param string|null $page    The page's address in its language, or null.
 * @param array       $site    afoideli_enquiry_site().
 * @param string      $origin  The site's address, before every path.
 * @param int         $now     The milliseconds.
 * @return string
 */
function afoideli_enquiry_text( $request, $page, $site, $origin, $now ) {
	$words   = $site['mail']['words'];
	$form    = afoideli_enquiry_form_words();
	$address = static function ( $path ) use ( $origin ) {
		return $origin . $path;
	};
	$line    = static function ( $label, $value ) use ( $words ) {
		return $label . ': ' . ( '' === $value ? $words['none'] : $value );
	};
	$listed  = static function ( $title, $items ) use ( $address ) {
		if ( array() === $items ) {
			return array();
		}
		$lines = array( $title . ':' );
		foreach ( $items as $item ) {
			$lines[] = '- ' . $item['label'] . ( null === $item['href'] ? '' : ' (' . $address( $item['href'] ) . ')' );
		}
		return $lines;
	};
	$of_kind = static function ( $kind ) use ( $request ) {
		return array_values(
			array_filter(
				$request['items'],
				static function ( $item ) use ( $kind ) {
					return $kind === $item['kind'];
				}
			)
		);
	};
	$roles    = array(
		'homeowner' => 'roleHomeowner',
		'designer'  => 'roleDesigner',
		'engineer'  => 'roleEngineer',
		'hotel'     => 'roleHotel',
		'other'     => 'roleOther',
	);
	$showroom = AFOIDELI_ENQUIRY_ANY_SHOWROOM === $request['showroom'] ? (string) $form['showroomAny'] : (string) ( $site['showrooms'][ $request['showroom'] ] ?? $request['showroom'] );
	$category = null === $request['category'] ? null : ( $site['categories']['el'][ $request['category'] ] ?? null );

	$lines = array( $words['heading'], '', $line( $words['request'], afoideli_enquiry_type_words( $request['type'] ) ) );
	if ( null !== $category ) {
		$lines[] = $line( $words['category'], $category );
	}
	foreach ( $of_kind( 'page' ) as $item ) {
		$lines[] = $line( $form['about'], $item['label'] );
	}
	if ( null !== $page ) {
		$lines[] = $line( $words['page'], $address( $page ) );
	}
	$lines   = array_merge( $lines, $listed( $words['choices'], $of_kind( 'choice' ) ), $listed( $words['saved'], $of_kind( 'saved' ) ) );
	$lines[] = $line( $form['showroom'], $showroom );
	$lines[] = $line( $form['role'], (string) $form[ $roles[ $request['role'] ] ] );
	$lines[] = '';
	foreach ( array( 'name', 'email', 'phone', 'area' ) as $field ) {
		$lines[] = $line( $form[ $field ], $request[ $field ] );
	}
	$lines[] = '';
	$lines[] = $form['message'] . ':';
	$lines[] = '' === afoideli_enquiry_js_trim( $request['message'] ) ? $words['none'] : $request['message'];
	$lines[] = '';
	$lines[] = $line( $words['language'], $words['languages'][ $request['lang'] ] );
	$lines[] = $words['consent'] . ' «' . $site['consent'][ $request['lang'] ] . '»';
	$lines[] = $line( $words['received'], afoideli_enquiry_received_at( $now, $site ) );
	$lines[] = '';
	$lines[] = $words['reply'] . ' ' . $request['email'] . '.';
	return implode( "\n", $lines ) . "\n";
}

/**
 * One to five addresses, as lib/env.ts reads ENQUIRY_TO: split at commas, each trimmed, each an email address, none
 * twice (letter case aside). Null for anything else.
 *
 * @param mixed $value The setting.
 * @return string[]|null
 */
function afoideli_enquiry_parse_recipients( $value ) {
	try {
		if ( ! is_string( $value ) || ! afoideli_enquiry_is_utf8( $value ) || '' === afoideli_enquiry_js_trim( $value ) ) {
			return null;
		}
		$list = array_map( 'afoideli_enquiry_js_trim', explode( ',', $value ) );
		foreach ( $list as $address ) {
			if ( ! afoideli_enquiry_is_email( $address ) ) {
				return null;
			}
		}
	} catch ( Afoideli_Enquiry_Unreadable $error ) {
		return null;
	}
	if ( count( $list ) > AFOIDELI_ENQUIRY_MAX_RECIPIENTS || count( array_unique( array_map( 'strtolower', $list ) ) ) !== count( $list ) ) {
		return null;
	}
	return $list;
}

/**
 * The addresses when WordPress's mail takes each of them, else null. wp_mail() hands every address to PHPMailer, which
 * checks it with is_email(): an address the site's rule takes that is_email() refuses (one shorter than six characters,
 * or one that a plugin's is_email filter refuses) could not be sent to.
 *
 * @param string[]|null $list Addresses, or null.
 * @return string[]|null
 */
function afoideli_enquiry_mailable( $list ) {
	if ( null === $list ) {
		return null;
	}
	foreach ( $list as $address ) {
		if ( false === is_email( $address ) ) {
			return null;
		}
	}
	return $list;
}

/**
 * Where enquiries go, and from which setting: the constant AFOIDELI_ENQUIRY_TO of wp-config.php when it is defined; else
 * the theme's field under Settings, General (the option afoideli_enquiry_to) when it holds addresses; else the site's
 * administration email address. `to` is null when the setting in use is not valid: nothing can be sent then.
 *
 * @return array{source: string, to: string[]|null}
 */
function afoideli_enquiry_recipients() {
	if ( defined( 'AFOIDELI_ENQUIRY_TO' ) ) {
		$value = constant( 'AFOIDELI_ENQUIRY_TO' );
		return array(
			'source' => 'constant',
			'to'     => afoideli_enquiry_mailable( afoideli_enquiry_parse_recipients( is_array( $value ) ? implode( ',', array_filter( $value, 'is_string' ) ) : $value ) ),
		);
	}
	$option = get_option( 'afoideli_enquiry_to', '' );
	if ( is_string( $option ) && '' !== trim( $option ) ) {
		return array(
			'source' => 'option',
			'to'     => afoideli_enquiry_mailable( afoideli_enquiry_parse_recipients( $option ) ),
		);
	}
	$admin = get_option( 'admin_email', '' );
	return array(
		'source' => 'admin',
		'to'     => is_string( $admin ) ? afoideli_enquiry_mailable( afoideli_enquiry_parse_recipients( $admin ) ) : null,
	);
}

/**
 * Sends the email with wp_mail(): to the owner's addresses, Reply-To the visitor's address, from WordPress's own
 * address with the site's sender name, as plain UTF-8 text in base64. True only when wp_mail() returned true. Before
 * the message leaves, its recipients are checked as PHPMailer holds them: exactly the owner's addresses in To, the
 * visitor's address alone in Reply-To, the visitor's address in no recipient field, no attachment and no header of
 * PHPMailer's own added by hand; otherwise nothing is sent. The message is pinned as written: plain UTF-8 text.
 *
 * @param string[] $to       The owner's addresses.
 * @param string   $subject  The subject.
 * @param string   $text     The text.
 * @param string   $reply_to The visitor's address.
 * @param array    $site     afoideli_enquiry_site().
 * @return bool
 */
function afoideli_enquiry_send( $to, $subject, $text, $reply_to, $site ) {
	/**
	 * Filters the name the enquiry's email comes from: the site's, «Ιστότοπος <company>» as the Node site writes it.
	 *
	 * @param string $name The name.
	 */
	$name = apply_filters( 'afoideli_enquiry_from_name', (string) $site['sender'] );
	try {
		$usable = is_string( $name ) && afoideli_enquiry_is_utf8( $name ) && '' !== $name && ! afoideli_enquiry_has_unsendable( $name, false );
	} catch ( Afoideli_Enquiry_Unreadable $error ) {
		$usable = false;
	}
	$name = $usable ? $name : (string) $site['sender'];
	/**
	 * Filters the address the enquiry's email comes from. Empty (the default) leaves WordPress's own (wp_mail_from), the
	 * address an SMTP plugin or the host sends from. An address the mail account may not send from is often refused.
	 *
	 * @param string $address The address, or "".
	 */
	$from = apply_filters( 'afoideli_enquiry_from', '' );
	try {
		$from = is_string( $from ) && afoideli_enquiry_is_email( $from ) ? $from : '';
	} catch ( Afoideli_Enquiry_Unreadable $error ) {
		$from = '';
	}

	$set_name = static function () use ( $name ) {
		return $name;
	};
	$set_from = static function () use ( $from ) {
		return $from;
	};
	$owners   = array_map( 'strtolower', $to );
	$visitor  = strtolower( $reply_to );
	$prepare  = static function ( $mailer ) use ( $owners, $visitor, $text ) {
		// phpcs:disable WordPress.NamingConventions.ValidVariableName.UsedPropertyNotSnakeCase -- PHPMailer's own properties.
		// The message as written, whatever wp_mail_content_type, wp_mail_charset or a template plugin made of it: plain
		// UTF-8 text in base64, one part, no HTML, no alternative, no calendar.
		$mailer->isHTML( false );
		$mailer->ContentType = 'text/plain';
		$mailer->CharSet     = 'UTF-8';
		$mailer->Body        = $text;
		$mailer->AltBody     = '';
		$mailer->Ical        = '';
		$mailer->Encoding    = 'base64';
		// phpcs:enable WordPress.NamingConventions.ValidVariableName.UsedPropertyNotSnakeCase
		$addresses        = static function ( $list ) {
			return array_map(
				static function ( $entry ) {
					return strtolower( (string) $entry[0] );
				},
				$list
			);
		};
		$recipients       = $addresses( $mailer->getToAddresses() );
		$copies           = array_merge( $addresses( $mailer->getCcAddresses() ), $addresses( $mailer->getBccAddresses() ) );
		$replies          = array_values( $addresses( $mailer->getReplyToAddresses() ) );
		sort( $recipients );
		$expected = $owners;
		sort( $expected );
		// To holds the owner's addresses alone, whoever the visitor is (an owner trying the form with his own address
		// stands in To as an owner); a copy to the visitor's address would make the site a relay.
		// No attachment (an embedded picture is one), and none of the headers PHPMailer writes added again by hand.
		$managed = array( 'content-type', 'content-transfer-encoding', 'mime-version', 'to', 'cc', 'bcc', 'from', 'reply-to', 'subject', 'sender' );
		$added   = array_map(
			static function ( $header ) {
				return strtolower( trim( (string) $header[0] ) );
			},
			$mailer->getCustomHeaders()
		);
		if ( $recipients !== $expected || array( $visitor ) !== $replies || ( in_array( $visitor, $copies, true ) && ! in_array( $visitor, $owners, true ) )
			|| array() !== $mailer->getAttachments() || array() !== array_intersect( $added, $managed ) ) {
			// A message this send did not write: without recipients PHPMailer refuses it, and wp_mail() answers false.
			$mailer->clearAllRecipients();
		}
	};
	add_filter( 'wp_mail_from_name', $set_name );
	if ( '' !== $from ) {
		add_filter( 'wp_mail_from', $set_from );
	}
	add_action( 'phpmailer_init', $prepare, PHP_INT_MAX );
	try {
		$sent = wp_mail( $to, $subject, $text, array( 'Content-Type: text/plain; charset=UTF-8', 'Reply-To: ' . $reply_to ) );
	} finally {
		remove_filter( 'wp_mail_from_name', $set_name );
		remove_filter( 'wp_mail_from', $set_from );
		remove_action( 'phpmailer_init', $prepare, PHP_INT_MAX );
	}
	return true === $sent;
}
