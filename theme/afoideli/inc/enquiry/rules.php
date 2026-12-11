<?php
/**
 * The enquiry's rules, as the Node site states them (lib/mail/rules.ts) and reads a request with them
 * (lib/mail/request.ts): the fields and what each must be, what travels beside them, and the reading of a request that
 * refuses it whole when it is not one the form makes. Nothing is repaired: a value is taken as it came, or refused.
 * Ported line for line; tools/wp/enquiry-rules-test.mjs runs these functions and the site's own compiled TypeScript on
 * the same inputs and compares every answer.
 *
 * Plain PHP, with no WordPress function, so that the test runs it on its own. Lengths count UTF-16 code units, as an
 * input's maxlength and JavaScript's String.length count them; "trim" is JavaScript's trim; every pattern ends at \z,
 * where a PHP "$" would also match before a final line break.
 *
 * Every pattern that reads a visitor's text runs in linear time, whether PCRE's JIT is there or not, and fails closed:
 * a pattern that cannot give its answer (a PCRE error: a backtracking or JIT limit reached, text that is not UTF-8)
 * throws Afoideli_Enquiry_Unreadable, which refuses the whole request; it never lets a field pass.
 *
 * @package afoideli
 */

defined( 'ABSPATH' ) || exit;

/**
 * A request that cannot be read: a pattern could not give its answer on a visitor's text. The handler refuses the
 * request; the settings and the client address read such a value as no value.
 */
class Afoideli_Enquiry_Unreadable extends RuntimeException {
}

/**
 * Whether a pattern matches a visitor's text; a PCRE error throws instead of answering no.
 *
 * @param string $pattern A pattern that runs in linear time.
 * @param string $subject The text.
 * @return bool
 * @throws Afoideli_Enquiry_Unreadable When PCRE cannot answer.
 */
function afoideli_enquiry_match( $pattern, $subject ) {
	$found = preg_match( $pattern, (string) $subject );
	if ( false === $found ) {
		throw new Afoideli_Enquiry_Unreadable( 'pattern' );
	}
	return 1 === $found;
}

/**
 * A visitor's text with a pattern's matches replaced; a PCRE error throws instead of answering an empty text.
 *
 * @param string $pattern     A pattern that runs in linear time.
 * @param string $replacement The replacement.
 * @param string $subject     The text.
 * @return string
 * @throws Afoideli_Enquiry_Unreadable When PCRE cannot answer.
 */
function afoideli_enquiry_replace( $pattern, $replacement, $subject ) {
	$text = preg_replace( $pattern, $replacement, (string) $subject );
	if ( null === $text ) {
		throw new Afoideli_Enquiry_Unreadable( 'pattern' );
	}
	return $text;
}

/** The request types, in the form's order (lib/content/constants.ts, ENQUIRY_TYPES). */
const AFOIDELI_ENQUIRY_TYPES = array( 'info', 'samples', 'project', 'showroom' );

/** Who is asking, the form's second select (ENQUIRY_ROLES). */
const AFOIDELI_ENQUIRY_ROLES = array( 'homeowner', 'designer', 'engineer', 'hotel', 'other' );

/** The showroom select's last option, «Όποιο εξυπηρετεί» (ANY_SHOWROOM). */
const AFOIDELI_ENQUIRY_ANY_SHOWROOM = 'any';

/** The names of what travels beside the visitor's fields (CARRIED). */
const AFOIDELI_ENQUIRY_CARRIED = array(
	'item'     => 'item',
	'page'     => 'page',
	'lang'     => 'lang',
	'token'    => 'token',
	'trap'     => 'website',
	'category' => 'category',
);

/** The fields a visitor fills in, in the form's order (ENQUIRY_FIELDS). */
const AFOIDELI_ENQUIRY_FIELDS = array( 'type', 'showroom', 'role', 'name', 'email', 'phone', 'area', 'message', 'consent' );

/** The text fields, each a line but the message (TEXT_FIELDS). */
const AFOIDELI_ENQUIRY_TEXT_FIELDS = array( 'name', 'email', 'phone', 'area', 'message' );

/** The longest each text field may be, in UTF-16 code units (FIELD_LIMITS). */
const AFOIDELI_ENQUIRY_FIELD_LIMITS = array(
	'name'    => 120,
	'email'   => 254,
	'phone'   => 40,
	'area'    => 120,
	'message' => 5000,
);

/** Items one request attaches, one item's words, an address (ATTACHMENT_LIMITS). */
const AFOIDELI_ENQUIRY_ATTACHMENTS = array(
	'items' => 50,
	'label' => 300,
	'path'  => 300,
);

/** The longest a carried value may be: an item's JSON, the token, the honeypot (request.ts, CARRIED_LIMITS). */
const AFOIDELI_ENQUIRY_CARRIED_LIMITS = array(
	'item'  => 1000,
	'token' => 200,
	'trap'  => 1000,
);

/** How long a form must have been open before it is sent, in milliseconds (MIN_FILL_MS). */
const AFOIDELI_ENQUIRY_MIN_FILL_MS = 3000;

/** The site's languages (lib/content/constants.ts, LOCALES). */
const AFOIDELI_ENQUIRY_LANGS = array( 'el', 'en' );

/**
 * Unicode's format characters (General Category Cf) as the Node site's runtime knows them (Node 22: Unicode 17), written
 * out so that the answer does not depend on the Unicode version of the server's PCRE library (PHP 8.3's knows Unicode 14,
 * without U+13439 to U+1343F). tools/wp/enquiry-rules-test.mjs compares every code point with JavaScript's \p{Cf}.
 */
const AFOIDELI_ENQUIRY_CF = '\x{AD}\x{600}-\x{605}\x{61C}\x{6DD}\x{70F}\x{890}-\x{891}\x{8E2}\x{180E}\x{200B}-\x{200F}\x{202A}-\x{202E}\x{2060}-\x{2064}\x{2066}-\x{206F}\x{FEFF}\x{FFF9}-\x{FFFB}\x{110BD}\x{110CD}\x{13430}-\x{1343F}\x{1BCA0}-\x{1BCA3}\x{1D173}-\x{1D17A}\x{E0001}\x{E0020}-\x{E007F}';

/** JavaScript's white space and line terminators, which its trim() removes. */
const AFOIDELI_ENQUIRY_JS_SPACE = '\x{9}-\x{D}\x{20}\x{A0}\x{1680}\x{2000}-\x{200A}\x{2028}\x{2029}\x{202F}\x{205F}\x{3000}\x{FEFF}';

/**
 * Text with JavaScript's trim() applied, in linear time: the leading white space taken once (a possessive run), then the
 * text up to its last character that is not white space (a greedy run that gives back one character at a time from the
 * end). An alternation that looked for trailing white space from every position (`\s+\z`) took time in the square of
 * a run of inner white space without PCRE's JIT.
 *
 * @param string $text Valid UTF-8.
 * @return string
 * @throws Afoideli_Enquiry_Unreadable When PCRE cannot answer.
 */
function afoideli_enquiry_js_trim( $text ) {
	if ( 1 !== preg_match( '/^[' . AFOIDELI_ENQUIRY_JS_SPACE . ']*+((?:.*[^' . AFOIDELI_ENQUIRY_JS_SPACE . '])?)/su', (string) $text, $match ) ) {
		throw new Afoideli_Enquiry_Unreadable( 'trim' );
	}
	return $match[1];
}

/**
 * Whether a string is valid UTF-8.
 *
 * @param string $text Bytes.
 * @return bool
 */
function afoideli_enquiry_is_utf8( $text ) {
	return is_string( $text ) && 1 === preg_match( '//u', $text );
}

/**
 * The length of valid UTF-8 text in UTF-16 code units, as JavaScript counts it: a character outside the Basic
 * Multilingual Plane counts two. Counted from the bytes, with no pattern: each character is its bytes but its
 * continuation bytes (0x80 to 0xBF), and each four-byte character (lead byte 0xF0 to 0xF4) counts once more.
 *
 * @param string $text Valid UTF-8.
 * @return int
 */
function afoideli_enquiry_length( $text ) {
	$text  = (string) $text;
	$bytes = count_chars( $text, 1 );
	$units = strlen( $text );
	foreach ( $bytes as $byte => $count ) {
		if ( $byte >= 0x80 && $byte <= 0xBF ) {
			$units -= $count;
		} elseif ( $byte >= 0xF0 && $byte <= 0xF7 ) {
			$units += $count;
		}
	}
	return $units;
}

/**
 * An email address as a reply can be sent to it (EMAIL_ADDRESS, isEmailAddress): a dot-atom local part of at most 64
 * characters, an at sign, and a domain of at least two labels. ASCII only, with no space, quote, comma, angle bracket or
 * line break, so that it can stand in the Reply-To header as it is.
 *
 * @param string $value The value.
 * @return bool
 */
function afoideli_enquiry_is_email( $value ) {
	$atext = '[A-Za-z0-9!#$%&\'*+\/=?^_`{|}~-]';
	$label = '[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?';
	return is_string( $value ) && afoideli_enquiry_is_utf8( $value ) && afoideli_enquiry_length( $value ) <= AFOIDELI_ENQUIRY_FIELD_LIMITS['email']
		&& afoideli_enquiry_match( '/^(?=[^@]{1,64}@)' . $atext . '+(?:\.' . $atext . '+)*@' . $label . '(?:\.' . $label . ')+\z/u', $value );
}

/**
 * Whether text holds a character that cannot be sent (hasUnsendableCharacter): a control character other than the tab
 * and the message's line breaks, or a direction override or isolate; a one-line field also refuses line breaks, tabs
 * and invisible format characters (Unicode's Cf, but the zero-width non-joiner and joiner).
 *
 * @param string $value     Valid UTF-8.
 * @param bool   $multiline Whether the field is the message.
 * @return bool
 */
function afoideli_enquiry_has_unsendable( $value, $multiline ) {
	if ( afoideli_enquiry_match( '/[\x{0}-\x{8}\x{B}\x{C}\x{E}-\x{1F}\x{7F}-\x{9F}\x{202A}-\x{202E}\x{2066}-\x{2069}]/u', $value ) ) {
		return true;
	}
	return ! $multiline && ( afoideli_enquiry_match( '/[\r\n\x{2028}\x{2029}\x{85}]/u', $value ) || str_contains( $value, "\t" ) || afoideli_enquiry_match( '/(?![\x{200C}\x{200D}])[' . AFOIDELI_ENQUIRY_CF . ']/u', $value ) );
}

/**
 * Whether a text field must be filled in: the name and the email address (isRequired).
 *
 * @param string $field A text field.
 * @return bool
 */
function afoideli_enquiry_is_required( $field ) {
	return 'name' === $field || 'email' === $field;
}

/**
 * A text field's problem with what it holds, or null (textProblem). Spaces and invisible characters alone are no value.
 *
 * @param string $field A text field.
 * @param string $value Valid UTF-8.
 * @return string|null "required", "long", "characters" or "email".
 */
function afoideli_enquiry_text_problem( $field, $value ) {
	if ( '' === afoideli_enquiry_js_trim( afoideli_enquiry_replace( '/[' . AFOIDELI_ENQUIRY_CF . ']/u', '', $value ) ) ) {
		if ( afoideli_enquiry_is_required( $field ) ) {
			return 'required';
		}
		return '' === afoideli_enquiry_js_trim( $value ) ? null : 'characters';
	}
	if ( afoideli_enquiry_length( $value ) > AFOIDELI_ENQUIRY_FIELD_LIMITS[ $field ] ) {
		return 'long';
	}
	if ( afoideli_enquiry_has_unsendable( $value, 'message' === $field ) ) {
		return 'characters';
	}
	if ( 'email' === $field && ! afoideli_enquiry_is_email( $value ) ) {
		return 'email';
	}
	return null;
}

/**
 * A page's path in the site's own address grammar (isSitePath): one leading slash, then segments of lower-case Latin
 * letters, digits and hyphens; no query, fragment, percent sign or dot.
 *
 * @param mixed $value The value.
 * @return bool
 */
function afoideli_enquiry_is_site_path( $value ) {
	return is_string( $value ) && strlen( $value ) <= AFOIDELI_ENQUIRY_ATTACHMENTS['path'] && afoideli_enquiry_match( '/^\/(?:[a-z0-9-]+(?:\/[a-z0-9-]+)*)?\z/', $value );
}

/**
 * An attached item's address (isItemPath): a record's page, in either language, and for a selection its query of short
 * keys and plain values.
 *
 * @param mixed $value The value.
 * @return bool
 */
function afoideli_enquiry_is_item_path( $value ) {
	return is_string( $value ) && strlen( $value ) <= AFOIDELI_ENQUIRY_ATTACHMENTS['path']
		&& afoideli_enquiry_match( '/^\/(?:en\/)?(?:brands|collections|products|showrooms)\/[a-z0-9-]+(?:\?[a-z]{1,3}=[A-Za-z0-9._-]{1,60}(?:&[a-z]{1,3}=[A-Za-z0-9._-]{1,60}){0,9})?\z/', $value );
}

/**
 * The pairs of an application/x-www-form-urlencoded body, in order, every pair kept (a key may come twice, as the
 * attached items do), read as the URL standard reads them: split at "&", empty parts skipped, name and value split at
 * the first "=", "+" a space, then percent-decoded. Null when a name or value is not valid UTF-8: the form's script never
 * sends one.
 *
 * @param string $body The raw body.
 * @return array<int, array{0: string, 1: string}>|null
 */
function afoideli_enquiry_parse_body( $body ) {
	$pairs = array();
	foreach ( explode( '&', (string) $body ) as $part ) {
		if ( '' === $part ) {
			continue;
		}
		$at    = strpos( $part, '=' );
		$name  = urldecode( false === $at ? $part : substr( $part, 0, $at ) );
		$value = urldecode( false === $at ? '' : substr( $part, $at + 1 ) );
		if ( ! afoideli_enquiry_is_utf8( $name ) || ! afoideli_enquiry_is_utf8( $value ) ) {
			return null;
		}
		$pairs[] = array( $name, $value );
	}
	return $pairs;
}

/**
 * Every value of a key, in order.
 *
 * @param array  $pairs The request's pairs.
 * @param string $key   A name.
 * @return string[]
 */
function afoideli_enquiry_all( $pairs, $key ) {
	$values = array();
	foreach ( $pairs as $pair ) {
		if ( $pair[0] === $key ) {
			$values[] = $pair[1];
		}
	}
	return $values;
}

/**
 * The one value of a key, "" when absent (request.ts, single): a key given twice, or longer than its limit, is not what
 * the form sends.
 *
 * @param array    $pairs The request's pairs.
 * @param string   $key   A name.
 * @param int|null $limit The longest it may be, in UTF-16 code units; null for no limit.
 * @return string|null Null when the request is not the form's.
 */
function afoideli_enquiry_single( $pairs, $key, $limit = null ) {
	$values = afoideli_enquiry_all( $pairs, $key );
	if ( count( $values ) > 1 ) {
		return null;
	}
	$value = isset( $values[0] ) ? $values[0] : '';
	return null !== $limit && afoideli_enquiry_length( $value ) > $limit ? null : $value;
}

/**
 * The attached items (request.ts, items): at most ATTACHMENT_LIMITS items, each the JSON of exactly {kind: "page"} or
 * {kind: "choice" | "saved", href: an item's address}, and the page's own record once.
 *
 * @param array $pairs The request's pairs.
 * @return array<int, array{kind: string, href: string|null}>|null Null when the request is not the form's.
 */
function afoideli_enquiry_items( $pairs ) {
	$raw = afoideli_enquiry_all( $pairs, AFOIDELI_ENQUIRY_CARRIED['item'] );
	if ( count( $raw ) > AFOIDELI_ENQUIRY_ATTACHMENTS['items'] ) {
		return null;
	}
	$items = array();
	$pages = 0;
	foreach ( $raw as $entry ) {
		if ( afoideli_enquiry_length( $entry ) > AFOIDELI_ENQUIRY_CARRIED_LIMITS['item'] ) {
			return null;
		}
		$item = json_decode( $entry, true );
		if ( ! is_array( $item ) || ! isset( $item['kind'] ) || ! is_string( $item['kind'] ) ) {
			return null;
		}
		$keys = array_keys( $item );
		sort( $keys, SORT_STRING );
		if ( 'page' === $item['kind'] && array( 'kind' ) === $keys ) {
			$items[] = array(
				'kind' => 'page',
				'href' => null,
			);
			++$pages;
		} elseif ( in_array( $item['kind'], array( 'choice', 'saved' ), true ) && array( 'href', 'kind' ) === $keys && afoideli_enquiry_is_item_path( $item['href'] ) ) {
			$items[] = array(
				'kind' => $item['kind'],
				'href' => $item['href'],
			);
		} else {
			return null;
		}
	}
	return $pages > 1 ? null : $items;
}

/**
 * The enquiry a request holds (request.ts, readEnquiry). `$showrooms` are the ids the form offers (ANY_SHOWROOM always
 * is), `$categories` the ids a request may be about. Three answers:
 *   - array( 'kind' => 'malformed' ): not what the form sends (a key it never writes, a key twice, an item that is not
 *     one, more items than it attaches, an address outside the site's grammar, a language the site does not have);
 *   - array( 'kind' => 'invalid', 'problems', 'values', 'token', 'trap' ): a field breaks a rule, in the form's order;
 *   - array( 'kind' => 'ok', 'request', 'token', 'trap' ).
 *
 * @param array    $pairs      The request's pairs (afoideli_enquiry_parse_body()).
 * @param string[] $showrooms  The showrooms' ids.
 * @param string[] $categories The categories' ids.
 * @return array
 */
function afoideli_enquiry_read( $pairs, $showrooms, $categories ) {
	$malformed = array( 'kind' => 'malformed' );
	$single    = array_merge( AFOIDELI_ENQUIRY_FIELDS, array( 'page', 'lang', 'token', 'website', 'category' ) );
	foreach ( $pairs as $pair ) {
		if ( ! in_array( $pair[0], $single, true ) && AFOIDELI_ENQUIRY_CARRIED['item'] !== $pair[0] && ! str_starts_with( $pair[0], '$ACTION' ) ) {
			return $malformed;
		}
	}
	$lang = afoideli_enquiry_single( $pairs, 'lang' );
	if ( ! in_array( $lang, AFOIDELI_ENQUIRY_LANGS, true ) ) {
		return $malformed;
	}
	$page = afoideli_enquiry_single( $pairs, 'page' );
	if ( null === $page || ( '' !== $page && ! afoideli_enquiry_is_site_path( $page ) ) ) {
		return $malformed;
	}
	$category = afoideli_enquiry_single( $pairs, 'category' );
	if ( null === $category || ( '' !== $category && ! in_array( $category, $categories, true ) ) ) {
		return $malformed;
	}
	$consent = afoideli_enquiry_single( $pairs, 'consent' );
	if ( null === $consent || ( '' !== $consent && 'on' !== $consent ) ) {
		return $malformed;
	}
	$token = afoideli_enquiry_single( $pairs, 'token', AFOIDELI_ENQUIRY_CARRIED_LIMITS['token'] );
	$trap  = afoideli_enquiry_single( $pairs, 'website', AFOIDELI_ENQUIRY_CARRIED_LIMITS['trap'] );
	$items = afoideli_enquiry_items( $pairs );
	if ( null === $token || null === $trap || null === $items ) {
		return $malformed;
	}
	$text = array();
	foreach ( AFOIDELI_ENQUIRY_TEXT_FIELDS as $field ) {
		$text[ $field ] = afoideli_enquiry_single( $pairs, $field );
		if ( null === $text[ $field ] ) {
			return $malformed;
		}
	}
	$values = array(
		'type'     => afoideli_enquiry_single( $pairs, 'type' ),
		'showroom' => afoideli_enquiry_single( $pairs, 'showroom' ),
		'role'     => afoideli_enquiry_single( $pairs, 'role' ),
	);
	if ( in_array( null, $values, true ) ) {
		return $malformed;
	}
	$values = array_merge( $values, $text, array( 'consent' => 'on' === $consent ) );

	$problems = array();
	$choice   = static function ( $field, $value, $allowed ) use ( &$problems ) {
		if ( '' === $value ) {
			$problems[] = array(
				'field'   => $field,
				'problem' => 'required',
			);
			return null;
		}
		if ( in_array( $value, $allowed, true ) ) {
			return $value;
		}
		$problems[] = array(
			'field'   => $field,
			'problem' => 'choice',
		);
		return null;
	};
	$type     = $choice( 'type', $values['type'], AFOIDELI_ENQUIRY_TYPES );
	$showroom = $choice( 'showroom', $values['showroom'], array_merge( array( AFOIDELI_ENQUIRY_ANY_SHOWROOM ), $showrooms ) );
	$role     = $choice( 'role', $values['role'], AFOIDELI_ENQUIRY_ROLES );
	foreach ( AFOIDELI_ENQUIRY_TEXT_FIELDS as $field ) {
		$problem = afoideli_enquiry_text_problem( $field, $text[ $field ] );
		if ( null !== $problem ) {
			$problems[] = array(
				'field'   => $field,
				'problem' => $problem,
			);
		}
	}
	if ( ! $values['consent'] ) {
		$problems[] = array(
			'field'   => 'consent',
			'problem' => 'consent',
		);
	}
	if ( array() !== $problems || null === $type || null === $showroom || null === $role ) {
		// In the form's order; a stable sort, as JavaScript's.
		$order = array_flip( AFOIDELI_ENQUIRY_FIELDS );
		$keyed = array();
		foreach ( $problems as $index => $problem ) {
			$keyed[] = array( $order[ $problem['field'] ], $index, $problem );
		}
		sort( $keyed );
		return array(
			'kind'     => 'invalid',
			'problems' => array_column( $keyed, 2 ),
			'values'   => $values,
			'token'    => $token,
			'trap'     => $trap,
		);
	}
	return array(
		'kind'    => 'ok',
		'request' => array_merge(
			array(
				'type'     => $type,
				'showroom' => $showroom,
				'role'     => $role,
			),
			$text,
			array(
				'items'    => $items,
				'page'     => '' === $page ? null : $page,
				'category' => '' === $category ? null : $category,
				'lang'     => $lang,
			)
		),
		'token'   => $token,
		'trap'    => $trap,
	);
}
