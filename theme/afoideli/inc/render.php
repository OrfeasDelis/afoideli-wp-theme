<?php
/**
 * Addresses and printing: afoideli_url() (SPEC.md, section 7), afoideli_render() (the tokens of section 3.1), the two
 * JSON blocks for the scripts (section 6) and the plain page shown when the pack cannot be read.
 *
 * @package afoideli
 */

defined( 'ABSPATH' ) || exit;

/** Flags for JSON printed inside <script>: no "<", ">" or "&" in the output, readable Greek. */
const AFOIDELI_JSON_FLAGS = JSON_HEX_TAG | JSON_HEX_AMP | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE;

/**
 * The site's home address with no trailing slash: the home option as stored (or WP_HOME), so that a plugin's filter
 * on home_url() (WPML's language folder) does not move the site's addresses. The scheme follows the request when it
 * is https, as home_url() does.
 *
 * @return string E.g. "https://example.gr" or "http://localhost:8881/sub".
 */
function afoideli_home() {
	static $home = null;
	if ( null !== $home ) {
		return $home;
	}
	if ( defined( 'WP_HOME' ) && is_string( WP_HOME ) && '' !== WP_HOME ) {
		$raw = WP_HOME;
	} else {
		$options = wp_load_alloptions();
		$raw     = isset( $options['home'] ) && is_string( $options['home'] ) ? $options['home'] : get_option( 'home' );
	}
	$raw    = untrailingslashit( (string) $raw );
	$scheme = is_ssl() ? 'https' : wp_parse_url( $raw, PHP_URL_SCHEME );
	$home   = untrailingslashit( set_url_scheme( $raw, is_string( $scheme ) ? $scheme : null ) );
	return $home;
}

/**
 * The path of the home address, "" at the root of the host, "/sub" for a site in a sub-folder.
 *
 * @return string
 */
function afoideli_home_path() {
	$path = wp_parse_url( afoideli_home(), PHP_URL_PATH );
	return is_string( $path ) ? untrailingslashit( $path ) : '';
}

/**
 * Whether addresses end in a slash: the permalink structure's own choice (WordPress's default and the live site's).
 *
 * @return bool
 */
function afoideli_slash() {
	$structure = get_option( 'permalink_structure' );
	return is_string( $structure ) && str_ends_with( $structure, '/' );
}

/**
 * The address part a site path becomes, after the home address: "/" for "/", "/en/" for "/en", and the path with the
 * slash the permalink setting asks for otherwise.
 *
 * @param string $path A site path without query or hash.
 * @return string
 */
function afoideli_url_path( $path ) {
	$path = '/' . trim( $path, '/' );
	if ( '/' === $path || '/en' === $path ) {
		return '/' === $path ? '/' : '/en/';
	}
	return afoideli_slash() ? $path . '/' : $path;
}

/**
 * The WordPress address of a site path, query and hash kept (SPEC.md, section 7).
 *
 * @param string $site_path E.g. "/en/collections/x?y=1#z".
 * @return string E.g. "https://example.gr/en/collections/x/?y=1#z". Not escaped.
 */
function afoideli_url( $site_path ) {
	$site_path = (string) $site_path;
	if ( preg_match( '#^[a-z][a-z0-9+.-]*:#i', $site_path ) || str_starts_with( $site_path, '//' ) ) {
		return $site_path;
	}
	$hash  = '';
	$query = '';
	$at    = strpos( $site_path, '#' );
	if ( false !== $at ) {
		$hash      = substr( $site_path, $at );
		$site_path = substr( $site_path, 0, $at );
	}
	$at = strpos( $site_path, '?' );
	if ( false !== $at ) {
		$query     = substr( $site_path, $at );
		$site_path = substr( $site_path, 0, $at );
	}
	return afoideli_home() . afoideli_url_path( $site_path ) . $query . $hash;
}

/** The tokens of a fragment (SPEC.md, section 3.1), as one pattern: groups 1 (a URL's site path) and 2 (an ALT's language). */
const AFOIDELI_TOKENS = '/%%(?:URL:([^"\'<>\s]*?)|ALT:([a-z]{2,3})|THEME|MEDIA)%%/';

/**
 * The address of the current page in another language, for the token %%ALT:<lang>%% (the footer's language links;
 * SPEC.md, section 7): on a pack page, the record's alternate in that language; on WordPress's own pages, on the Not
 * found page and when the record has no such alternate, the language's home. The filter afoideli_alt_url lets a
 * multilingual plugin give a WordPress page's own translation.
 *
 * @param string $lang A language code ("el", "en").
 * @return string The address, not escaped.
 */
function afoideli_alternate_url( $lang ) {
	$record = 'pack' === afoideli_page_kind() ? afoideli_page() : null;
	$home   = afoideli_url( 'en' === $lang ? '/en' : '/' );
	$path   = null !== $record && isset( $record['head']['alternates'][ $lang ] ) ? $record['head']['alternates'][ $lang ] : null;
	$url    = is_string( $path ) && '' !== $path ? afoideli_url( $path ) : $home;
	/**
	 * Filters the address of the current page in another language (the footer's language links, %%ALT:<lang>%%).
	 *
	 * @param string     $url    The record's alternate, or the language's home.
	 * @param string     $lang   The language.
	 * @param array|null $record The pack page's record; null on WordPress's own pages and on the Not found page.
	 */
	$url = apply_filters( 'afoideli_alt_url', $url, $lang, $record );
	return is_string( $url ) && '' !== $url ? $url : $home;
}

/**
 * Replaces the tokens of a fragment in one pass (SPEC.md, section 3.1): %%URL:<site path>%% by the site path's
 * address (the query and hash that follow the token stay as they are), %%ALT:<lang>%% by the current page's address
 * in that language, %%THEME%% by the theme's address and %%MEDIA%% by the picture store's. Fragments are the pack's
 * own templates and are printed only through this function.
 *
 * @param string $html A fragment.
 * @return string HTML ready to print.
 */
function afoideli_render( $html ) {
	static $theme = null;
	static $media = null;
	static $home  = null;
	if ( ! is_string( $html ) || '' === $html ) {
		return '';
	}
	if ( false === strpos( $html, '%%' ) ) {
		return $html;
	}
	if ( null === $theme ) {
		$theme = esc_url( get_template_directory_uri() );
		$media = esc_url( afoideli_media_base() );
		$home  = esc_url( afoideli_home() );
	}
	$paths = array();
	$alts  = array();
	return (string) preg_replace_callback(
		AFOIDELI_TOKENS,
		static function ( $match ) use ( $theme, $media, $home, &$paths, &$alts ) {
			if ( '%%THEME%%' === $match[0] ) {
				return $theme;
			}
			if ( '%%MEDIA%%' === $match[0] ) {
				return $media;
			}
			if ( isset( $match[2] ) && '' !== $match[2] ) {
				if ( ! isset( $alts[ $match[2] ] ) ) {
					$alts[ $match[2] ] = esc_url( afoideli_alternate_url( $match[2] ) );
				}
				return $alts[ $match[2] ];
			}
			if ( ! isset( $paths[ $match[1] ] ) ) {
				$paths[ $match[1] ] = $home . esc_attr( afoideli_url_path( $match[1] ) );
			}
			return $paths[ $match[1] ];
		},
		$html
	);
}

/**
 * Resolves a value of a record's head for use as an address or a text: tokens are replaced, and a site path becomes
 * its WordPress address. Not escaped: the caller escapes for where it prints.
 *
 * @param mixed $value A head value.
 * @return string
 */
function afoideli_head_value( $value ) {
	if ( ! is_scalar( $value ) ) {
		return '';
	}
	$value = (string) $value;
	if ( str_contains( $value, '%%' ) ) {
		$value = (string) preg_replace_callback(
			AFOIDELI_TOKENS,
			static function ( $match ) {
				if ( '%%THEME%%' === $match[0] ) {
					return get_template_directory_uri();
				}
				if ( '%%MEDIA%%' === $match[0] ) {
					return afoideli_media_base();
				}
				if ( isset( $match[2] ) && '' !== $match[2] ) {
					return afoideli_alternate_url( $match[2] );
				}
				return afoideli_home() . afoideli_url_path( $match[1] );
			},
			$value
		);
	}
	if ( str_starts_with( $value, '/' ) && ! str_starts_with( $value, '//' ) ) {
		$value = afoideli_url( $value );
	}
	return $value;
}

/**
 * Prints the two JSON blocks the scripts read (SPEC.md, section 6), before wp_footer().
 *
 * @param array|null $record The record whose islands are printed; null prints none.
 * @param string|null $key   The key given to the scripts: the pack page's, or null on WordPress's own pages.
 */
function afoideli_print_data( $record, $key ) {
	$theme  = get_template_directory_uri();
	$config = array(
		'lang'    => afoideli_lang(),
		'home'    => afoideli_home(),
		'theme'   => $theme,
		'media'   => afoideli_media_base(),
		'slash'   => afoideli_slash(),
		'data'    => $theme . '/data',
		'version' => afoideli_version(),
		'stage'   => afoideli_stage(),
		'key'     => $key,
		'contacts' => afoideli_shell( afoideli_lang() )['EnquirySiteProvider']['value']['contacts'] ?? null,
	);
	$islands = is_array( $record ) && isset( $record['islands'] ) && $record['islands'] instanceof \stdClass ? $record['islands'] : new \stdClass();
	/**
	 * Filters the config block the scripts read (SPEC 6), before it is printed: a part of the theme adds what its
	 * scripts need (the enquiry form's routes).
	 *
	 * @param array      $config The config.
	 * @param array|null $record The record printed: the pack page's, or the frame's on WordPress's own pages.
	 */
	$config = (array) apply_filters( 'afoideli_config', $config, $record );

	$config_json  = wp_json_encode( $config, AFOIDELI_JSON_FLAGS );
	$islands_json = wp_json_encode( $islands, AFOIDELI_JSON_FLAGS );
	// The JSON is escaped by its flags: no "<", ">" or "&" can end the element.
	echo '<script type="application/json" id="afoideli-config">' . ( false === $config_json ? '{}' : $config_json ) . '</script>' . "\n"; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped
	echo '<script type="application/json" id="afoideli-islands">' . ( false === $islands_json ? '{}' : $islands_json ) . '</script>' . "\n"; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped
}

/**
 * Answers with a plain page and stops, when the pack cannot give what the request needs: never a white screen and
 * never an error. Visitors read one honest sentence in the page's language; administrators also read why.
 *
 * @param int $status 503 when the site's data cannot be read, 404 when the Not found page itself cannot be.
 */
function afoideli_unavailable( $status = 503 ) {
	$lang = afoideli_lang();
	if ( ! headers_sent() ) {
		status_header( $status );
		nocache_headers();
		header( 'Content-Type: text/html; charset=utf-8' );
		if ( 503 === $status ) {
			header( 'Retry-After: 600' );
		}
	}
	if ( 404 === $status ) {
		$title = 'en' === $lang ? 'Page not found' : 'Η σελίδα δεν βρέθηκε';
		$text  = 'en' === $lang ? 'There is no page at this address.' : 'Δεν υπάρχει σελίδα σε αυτή τη διεύθυνση.';
	} else {
		$title = 'en' === $lang ? 'This page cannot be shown right now' : 'Η σελίδα δεν μπορεί να εμφανιστεί αυτή τη στιγμή';
		$text  = 'en' === $lang ? 'The website\'s pages could not be read. Please try again later.' : 'Οι σελίδες του ιστότοπου δεν διαβάστηκαν. Δοκιμάστε ξανά αργότερα.';
	}
	$detail = '';
	if ( is_user_logged_in() && current_user_can( 'switch_themes' ) ) {
		$problems = afoideli_pack_health();
		if ( array() !== $problems ) {
			$detail = '<p>' . esc_html__( 'For administrators: the theme\'s data folder is incomplete. Upload the theme\'s zip again.', 'afoideli' ) . '</p><ul><li>' . implode( '</li><li>', array_map( 'esc_html', $problems ) ) . '</li></ul>';
		}
	}
	printf(
		'<!DOCTYPE html><html lang="%1$s"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>%2$s</title><style>body{margin:0;background:#eee9df;color:#1d1c19;font:16px/1.55 "Helvetica Neue",Arial,sans-serif}main{max-width:40rem;padding:12vh 24px}h1{font-size:28px;line-height:1.15;font-weight:500;margin:0 0 16px}</style></head><body><main><h1>%2$s</h1><p>%3$s</p>%4$s</main></body></html>',
		esc_attr( $lang ),
		esc_html( $title ),
		esc_html( $text ),
		$detail // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- built from escaped parts above.
	);
	exit;
}
