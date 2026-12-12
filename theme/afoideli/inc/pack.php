<?php
/**
 * The pack: the site's pages, shared fragments and data, exported from the Node site into data/ (SPEC.md, section 3).
 *
 * Every read is checked. Whatever is missing, truncated, not JSON or of another format is recorded as a problem
 * (afoideli_pack_problems(), shown to administrators as a notice) and answered with null; nothing here raises an error
 * that could stop WordPress. A file name is never built from a request: keys only select entries of the index arrays,
 * and the files read are the fixed names below.
 *
 * @package afoideli
 */

defined( 'ABSPATH' ) || exit;

/** The pack format this theme reads (manifest.json's `format`). */
const AFOIDELI_PACK_FORMAT = 1;

/** The site's languages: Greek at the root, English under /en. */
const AFOIDELI_LANGS = array( 'el', 'en' );

/**
 * The folder that holds the pack.
 *
 * @return string Absolute path, no trailing slash.
 */
function afoideli_data_dir() {
	return get_template_directory() . '/data';
}

/**
 * Records a problem with the pack, once.
 *
 * @param string|null $message A sentence for administrators; null only reads the list.
 * @return string[] The problems met so far in this request.
 */
function afoideli_pack_problem( $message = null ) {
	static $problems = array();
	if ( is_string( $message ) && '' !== $message && ! in_array( $message, $problems, true ) ) {
		$problems[] = $message;
	}
	return $problems;
}

/**
 * The problems with the pack met so far in this request.
 *
 * @return string[]
 */
function afoideli_pack_problems() {
	return afoideli_pack_problem();
}

/**
 * Decodes JSON, answering null for anything that is not valid JSON.
 *
 * @param mixed $json  The text.
 * @param bool  $assoc Objects as arrays (true) or as stdClass (false).
 * @return mixed The value, or null.
 */
function afoideli_json_decode( $json, $assoc ) {
	if ( ! is_string( $json ) || '' === $json ) {
		return null;
	}
	try {
		return json_decode( $json, $assoc, 512, JSON_THROW_ON_ERROR );
	} catch ( \JsonException $error ) {
		return null;
	}
}

/**
 * A path inside the theme named by the manifest, checked: letters, digits, dot, dash, underscore and slashes, no
 * parent segment. A bare name is taken inside $folder; a path that starts with "assets/" is taken as it is.
 *
 * @param mixed  $file   The name the manifest gives.
 * @param string $folder The folder a bare name lives in, relative to the theme, e.g. "assets/css".
 * @return string|null The path relative to the theme, or null when it is not acceptable.
 */
function afoideli_theme_file( $file, $folder ) {
	if ( ! is_string( $file ) || '' === $file || ! preg_match( '#^[A-Za-z0-9._/-]+$#', $file ) ) {
		return null;
	}
	$file = ltrim( $file, '/' );
	if ( in_array( '..', explode( '/', $file ), true ) ) {
		return null;
	}
	return str_starts_with( $file, 'assets/' ) ? $file : $folder . '/' . $file;
}

/**
 * The manifest, read once per request and checked (SPEC.md, section 3).
 *
 * @return array|null Normalised manifest, or null when the pack cannot be used.
 */
function afoideli_manifest() {
	static $manifest = false;
	if ( false !== $manifest ) {
		return $manifest;
	}
	$manifest = null;

	$dir = afoideli_data_dir();
	if ( ! is_dir( $dir ) ) {
		afoideli_pack_problem( __( 'The theme\'s data folder (data/) is missing.', 'afoideli' ) );
		return null;
	}
	$file = $dir . '/manifest.json';
	if ( ! is_file( $file ) || ! is_readable( $file ) ) {
		afoideli_pack_problem( __( 'data/manifest.json is missing.', 'afoideli' ) );
		return null;
	}
	// phpcs:ignore WordPress.WP.AlternativeFunctions.file_get_contents_file_get_contents -- a local file of the theme.
	$data = afoideli_json_decode( file_get_contents( $file ), true );
	if ( ! is_array( $data ) ) {
		afoideli_pack_problem( __( 'data/manifest.json is not valid JSON.', 'afoideli' ) );
		return null;
	}
	if ( ! isset( $data['format'] ) || AFOIDELI_PACK_FORMAT !== $data['format'] ) {
		afoideli_pack_problem(
			sprintf(
				/* translators: 1: the pack's format, 2: the format this theme reads. */
				__( 'data/manifest.json is of format %1$s; this version of the theme reads format %2$s.', 'afoideli' ),
				isset( $data['format'] ) && is_scalar( $data['format'] ) ? (string) $data['format'] : '?',
				AFOIDELI_PACK_FORMAT
			)
		);
		return null;
	}

	$site  = isset( $data['site'] ) && is_array( $data['site'] ) ? $data['site'] : array();
	$media = isset( $data['mediaBase'] ) && is_string( $data['mediaBase'] ) ? rtrim( $data['mediaBase'], '/' ) : '';
	if ( '' !== $media && ! preg_match( '#^https://[A-Za-z0-9.-]+(?::[0-9]+)?$#', $media ) ) {
		afoideli_pack_problem( __( 'data/manifest.json names a picture store that is not an https origin; pictures from the store are left out.', 'afoideli' ) );
		$media = '';
	}

	$css = array();
	foreach ( isset( $data['css'] ) && is_array( $data['css'] ) ? $data['css'] : array() as $sheet ) {
		$id   = is_array( $sheet ) && isset( $sheet['id'] ) && is_string( $sheet['id'] ) ? $sheet['id'] : null;
		$path = is_array( $sheet ) && isset( $sheet['file'] ) ? afoideli_theme_file( $sheet['file'], 'assets/css' ) : null;
		if ( null !== $id && null !== $path && preg_match( '/^[A-Za-z0-9_-]+$/', $id ) ) {
			$css[ $id ] = $path;
		}
	}

	$fonts = array();
	foreach ( isset( $data['fonts'] ) && is_array( $data['fonts'] ) ? $data['fonts'] : array() as $font ) {
		$path = afoideli_theme_file( $font, 'assets/fonts' );
		if ( null !== $path ) {
			$fonts[] = $path;
		}
	}

	$langs = array_values( array_intersect( AFOIDELI_LANGS, isset( $data['langs'] ) && is_array( $data['langs'] ) ? $data['langs'] : AFOIDELI_LANGS ) );
	$count = isset( $data['counts'] ) && is_array( $data['counts'] ) ? $data['counts'] : array();

	$manifest = array(
		'commit'    => isset( $site['commit'] ) && is_string( $site['commit'] ) ? $site['commit'] : '',
		'repo'      => isset( $site['repo'] ) && is_string( $site['repo'] ) ? $site['repo'] : '',
		'stage'     => isset( $site['stage'] ) && is_string( $site['stage'] ) ? $site['stage'] : 'review',
		'version'   => isset( $data['version'] ) && is_string( $data['version'] ) && preg_match( '/^[a-z0-9-]{1,64}$/', $data['version'] ) ? $data['version'] : '',
		'built'     => isset( $data['built'] ) && is_string( $data['built'] ) ? $data['built'] : '',
		'mediaBase' => $media,
		'langs'     => $langs,
		'htmlClass' => isset( $data['htmlClass'] ) && is_string( $data['htmlClass'] ) ? $data['htmlClass'] : '',
		'css'       => $css,
		'fonts'     => $fonts,
		'counts'    => array_map( 'intval', array_intersect_key( $count, array_flip( AFOIDELI_LANGS ) ) ),
		'files'     => isset( $data['files'] ) && is_array( $data['files'] ) ? $data['files'] : array(),
		'scripts'   => isset( $data['scripts'] ) && is_array( $data['scripts'] ) ? $data['scripts'] : null,
	);
	return $manifest;
}

/**
 * Whether the pack can be used at all: its manifest is there, readable and of this theme's format.
 *
 * @return bool
 */
function afoideli_pack_ready() {
	return null !== afoideli_manifest();
}

/**
 * A manifest value, with a default when the pack cannot be used.
 *
 * @param string $name    Key of afoideli_manifest().
 * @param mixed  $default Value when the manifest is not there.
 * @return mixed
 */
function afoideli_manifest_value( $name, $default = '' ) {
	$manifest = afoideli_manifest();
	return null !== $manifest && array_key_exists( $name, $manifest ) ? $manifest[ $name ] : $default;
}

/**
 * The pack's content version, falling back to the source commit for existing full exports.
 *
 * @return string
 */
function afoideli_version() {
	$version = (string) afoideli_manifest_value( 'version', '' );
	return '' !== $version ? $version : substr( (string) afoideli_manifest_value( 'commit', '' ), 0, 8 );
}

/**
 * The site's stage as the pack was built: "review" or "production".
 *
 * @return string
 */
function afoideli_stage() {
	return (string) afoideli_manifest_value( 'stage', 'review' );
}

/**
 * The picture store's origin, with no trailing slash, or "" when the pack names none.
 *
 * @return string
 */
function afoideli_media_base() {
	return (string) afoideli_manifest_value( 'mediaBase', '' );
}

/**
 * The class the site gives <html> (its font variable), from the manifest.
 *
 * @return string
 */
function afoideli_html_class() {
	return (string) afoideli_manifest_value( 'htmlClass', '' );
}

/**
 * An index of the pack: a PHP file returning [ key => [offset, length] ], loaded with include so that opcache keeps
 * the array compiled. Only the three index names of SPEC.md are accepted.
 *
 * @param string $name "pages-el", "pages-en" or "frags".
 * @return array|null
 */
function afoideli_index( $name ) {
	static $indexes = array();
	if ( ! in_array( $name, array( 'pages-el', 'pages-en', 'frags' ), true ) ) {
		return null;
	}
	if ( array_key_exists( $name, $indexes ) ) {
		return $indexes[ $name ];
	}
	$indexes[ $name ] = null;
	if ( ! afoideli_pack_ready() ) {
		return null;
	}

	$file = afoideli_data_dir() . '/' . $name . '.idx.php';
	if ( ! is_file( $file ) ) {
		/* translators: %s: a file of the theme's data folder. */
		afoideli_pack_problem( sprintf( __( '%s is missing.', 'afoideli' ), 'data/' . $name . '.idx.php' ) );
		return null;
	}
	try {
		$index = include $file;
	} catch ( \Throwable $error ) {
		/* translators: %s: a file of the theme's data folder. */
		afoideli_pack_problem( sprintf( __( '%s cannot be read: it is damaged or incomplete.', 'afoideli' ), 'data/' . $name . '.idx.php' ) );
		return null;
	}
	if ( ! is_array( $index ) ) {
		/* translators: %s: a file of the theme's data folder. */
		afoideli_pack_problem( sprintf( __( '%s does not hold an index.', 'afoideli' ), 'data/' . $name . '.idx.php' ) );
		return null;
	}
	$indexes[ $name ] = $index;
	return $index;
}

/**
 * Reads one record of a pack file: seeks to its offset, reads its length and inflates it (raw DEFLATE).
 *
 * @param string $pack  "pages-el", "pages-en" or "frags".
 * @param mixed  $entry The index entry, [offset, length].
 * @return string|null The record's JSON text, or null.
 */
function afoideli_pack_read( $pack, $entry ) {
	static $handles = array();
	$file = 'data/' . $pack . '.pack';

	if ( ! is_array( $entry ) || ! isset( $entry[0], $entry[1] ) || ! is_int( $entry[0] ) || ! is_int( $entry[1] ) || $entry[0] < 0 || $entry[1] < 1 ) {
		/* translators: %s: a file of the theme's data folder. */
		afoideli_pack_problem( sprintf( __( 'An entry of the index of %s is not an offset and a length.', 'afoideli' ), $file ) );
		return null;
	}
	if ( ! array_key_exists( $pack, $handles ) ) {
		$path              = afoideli_data_dir() . '/' . $pack . '.pack';
		// phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_fopen -- reading the theme's own file.
		$handles[ $pack ] = is_file( $path ) && is_readable( $path ) ? fopen( $path, 'rb' ) : false;
		if ( false === $handles[ $pack ] ) {
			/* translators: %s: a file of the theme's data folder. */
			afoideli_pack_problem( sprintf( __( '%s is missing.', 'afoideli' ), $file ) );
		}
	}
	$handle = $handles[ $pack ];
	if ( false === $handle || 0 !== fseek( $handle, $entry[0] ) ) {
		return null;
	}

	$raw  = '';
	$left = $entry[1];
	while ( $left > 0 ) {
		// phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_fread -- reading the theme's own file.
		$chunk = fread( $handle, $left );
		if ( false === $chunk || '' === $chunk ) {
			break;
		}
		$raw  .= $chunk;
		$left -= strlen( $chunk );
	}
	if ( 0 !== $left ) {
		/* translators: %s: a file of the theme's data folder. */
		afoideli_pack_problem( sprintf( __( '%s ends before a record its index names: the file is incomplete.', 'afoideli' ), $file ) );
		return null;
	}

	// gzinflate() warns on damaged data; the answer false is checked, so the warning is not wanted in the log.
	$json = @gzinflate( $raw ); // phpcs:ignore WordPress.PHP.NoSilencedErrors.Discouraged
	if ( false === $json ) {
		/* translators: %s: a file of the theme's data folder. */
		afoideli_pack_problem( sprintf( __( 'A record of %s is damaged.', 'afoideli' ), $file ) );
		return null;
	}
	return $json;
}

/**
 * Converts decoded JSON objects to arrays, for the parts of a record that PHP reads (its head).
 *
 * @param mixed $value Decoded JSON.
 * @return mixed
 */
function afoideli_to_array( $value ) {
	if ( $value instanceof \stdClass ) {
		$value = get_object_vars( $value );
	}
	if ( is_array( $value ) ) {
		foreach ( $value as $name => $item ) {
			$value[ $name ] = afoideli_to_array( $item );
		}
	}
	return $value;
}

/**
 * A page record (SPEC.md, section 3), or null.
 *
 * The record must name the key and the language it was asked for, so that an index that does not belong to its pack
 * (a file replaced halfway) can never show one page at another's address. `islands` stays as decoded objects, so that
 * printing it again gives the same JSON ({} stays {}).
 *
 * @param string $lang "el" or "en".
 * @param string $key  A key: the site path without the /en prefix.
 * @return array|null [ key, lang, status, head, css, pre, main, post, islands ]
 */
function afoideli_pack_get( $lang, $key ) {
	static $records = array();
	if ( ! in_array( $lang, AFOIDELI_LANGS, true ) || ! is_string( $key ) ) {
		return null;
	}
	$cache = $lang . ' ' . $key;
	if ( array_key_exists( $cache, $records ) ) {
		return $records[ $cache ];
	}
	$records[ $cache ] = null;

	$index = afoideli_index( 'pages-' . $lang );
	if ( null === $index || ! isset( $index[ $key ] ) ) {
		return null;
	}
	$data = afoideli_json_decode( afoideli_pack_read( 'pages-' . $lang, $index[ $key ] ), false );
	$file = 'data/pages-' . $lang . '.pack';
	if ( ! $data instanceof \stdClass ) {
		/* translators: %s: a file of the theme's data folder. */
		afoideli_pack_problem( sprintf( __( 'A record of %s is not valid JSON.', 'afoideli' ), $file ) );
		return null;
	}
	if ( ! isset( $data->key, $data->main, $data->pre, $data->post ) || $key !== $data->key || ( isset( $data->lang ) && $lang !== $data->lang )
		|| ! is_string( $data->main ) || ! is_string( $data->pre ) || ! is_string( $data->post ) ) {
		/* translators: %s: a file of the theme's data folder. */
		afoideli_pack_problem( sprintf( __( 'A record of %s does not match its index: upload the theme again.', 'afoideli' ), $file ) );
		return null;
	}

	$head = isset( $data->head ) ? afoideli_to_array( $data->head ) : array();
	$css  = isset( $data->css ) && is_array( $data->css ) ? array_values( array_filter( $data->css, 'is_string' ) ) : array();

	$records[ $cache ] = array(
		'key'     => $key,
		'lang'    => $lang,
		'status'  => isset( $data->status ) && is_int( $data->status ) ? $data->status : 200,
		'head'    => is_array( $head ) ? $head : array(),
		'css'     => $css,
		'pre'     => $data->pre,
		'main'    => $data->main,
		'post'    => $data->post,
		'islands' => isset( $data->islands ) && $data->islands instanceof \stdClass ? $data->islands : new \stdClass(),
	);
	return $records[ $cache ];
}

/**
 * A shared fragment by id: its HTML, tokens not yet replaced. A fragment record is the JSON of the fragment's HTML
 * string; an object with an "html" member is accepted too.
 *
 * @param string $id The fragment's id (16 hex characters).
 * @return string|null
 */
function afoideli_frag( $id ) {
	static $frags = array();
	if ( ! is_string( $id ) || '' === $id ) {
		return null;
	}
	if ( array_key_exists( $id, $frags ) ) {
		return $frags[ $id ];
	}
	$frags[ $id ] = null;

	$index = afoideli_index( 'frags' );
	if ( null === $index ) {
		return null;
	}
	if ( ! isset( $index[ $id ] ) ) {
		afoideli_pack_problem( __( 'A page names a fragment that data/frags.idx.php does not list.', 'afoideli' ) );
		return null;
	}
	$data = afoideli_json_decode( afoideli_pack_read( 'frags', $index[ $id ] ), false );
	if ( $data instanceof \stdClass && isset( $data->html ) ) {
		$data = $data->html;
	}
	if ( ! is_string( $data ) ) {
		afoideli_pack_problem( __( 'A record of data/frags.pack is not a fragment.', 'afoideli' ) );
		return null;
	}
	$frags[ $id ] = $data;
	return $data;
}

/**
 * A record with its fragments resolved, ready to print: null when the record or one of its fragments is missing.
 *
 * @param string $lang "el" or "en".
 * @param string $key  The key.
 * @return array|null The record, with "pre" and "post" holding HTML instead of fragment ids.
 */
function afoideli_pack_page( $lang, $key ) {
	$record = afoideli_pack_get( $lang, $key );
	if ( null === $record ) {
		return null;
	}
	$pre  = afoideli_frag( $record['pre'] );
	$post = afoideli_frag( $record['post'] );
	if ( null === $pre || null === $post ) {
		return null;
	}
	$record['pre']  = $pre;
	$record['post'] = $post;
	return $record;
}

/**
 * Whether a key is in a language's index (without reading the record).
 *
 * @param string $lang "el" or "en".
 * @param string $key  The key.
 * @return bool
 */
function afoideli_pack_has( $lang, $key ) {
	if ( ! in_array( $lang, AFOIDELI_LANGS, true ) || ! in_array( $lang, (array) afoideli_manifest_value( 'langs', array() ), true ) ) {
		return false;
	}
	$index = afoideli_index( 'pages-' . $lang );
	return null !== $index && is_string( $key ) && isset( $index[ $key ] );
}

/**
 * One of the pack's JSON files, decoded to arrays, read once per request.
 *
 * @param string $name A file of data/ without ".json": shell-el, shell-en, messages-el, messages-en, redirects.
 * @return array|null
 */
function afoideli_data_json( $name ) {
	static $files = array();
	if ( ! in_array( $name, array( 'shell-el', 'shell-en', 'messages-el', 'messages-en', 'redirects' ), true ) ) {
		return null;
	}
	if ( array_key_exists( $name, $files ) ) {
		return $files[ $name ];
	}
	$files[ $name ] = null;
	if ( ! afoideli_pack_ready() ) {
		return null;
	}
	$path = afoideli_data_dir() . '/' . $name . '.json';
	if ( ! is_file( $path ) ) {
		/* translators: %s: a file of the theme's data folder. */
		afoideli_pack_problem( sprintf( __( '%s is missing.', 'afoideli' ), 'data/' . $name . '.json' ) );
		return null;
	}
	// phpcs:ignore WordPress.WP.AlternativeFunctions.file_get_contents_file_get_contents -- a local file of the theme.
	$data = afoideli_json_decode( file_get_contents( $path ), true );
	if ( ! is_array( $data ) ) {
		/* translators: %s: a file of the theme's data folder. */
		afoideli_pack_problem( sprintf( __( '%s is not valid JSON.', 'afoideli' ), 'data/' . $name . '.json' ) );
		return null;
	}
	$files[ $name ] = $data;
	return $data;
}

/**
 * The data of the frame components that is the same on every page of a language (SPEC.md, section 3).
 *
 * @param string $lang "el" or "en".
 * @return array|null
 */
function afoideli_shell( $lang ) {
	return in_array( $lang, AFOIDELI_LANGS, true ) ? afoideli_data_json( 'shell-' . $lang ) : null;
}

/**
 * The site's interface words of a language (messages/<lang>.json of the site).
 *
 * @param string $lang "el" or "en".
 * @return array|null
 */
function afoideli_messages( $lang ) {
	return in_array( $lang, AFOIDELI_LANGS, true ) ? afoideli_data_json( 'messages-' . $lang ) : null;
}

/**
 * One of the site's interface words, by its dotted key, with a fallback.
 *
 * @param string $lang     "el" or "en".
 * @param string $key      E.g. "site.common.home".
 * @param string $fallback Used when the pack has no such word.
 * @return string Plain text.
 */
function afoideli_word( $lang, $key, $fallback ) {
	$value = afoideli_messages( $lang );
	foreach ( explode( '.', $key ) as $part ) {
		if ( ! is_array( $value ) || ! isset( $value[ $part ] ) ) {
			return $fallback;
		}
		$value = $value[ $part ];
	}
	return is_string( $value ) && '' !== $value ? $value : $fallback;
}

/**
 * The redirects of the pack as a map from site path to site path (SPEC.md, section 3: redirects.json).
 *
 * @return array<string, string>
 */
function afoideli_redirects() {
	static $map = null;
	if ( null !== $map ) {
		return $map;
	}
	$map = array();
	foreach ( (array) afoideli_data_json( 'redirects' ) as $redirect ) {
		if ( is_array( $redirect ) && isset( $redirect['from'], $redirect['to'] ) && is_string( $redirect['from'] ) && is_string( $redirect['to'] )
			&& str_starts_with( $redirect['from'], '/' ) && str_starts_with( $redirect['to'], '/' ) && ! str_starts_with( $redirect['to'], '//' ) ) {
			$map[ $redirect['from'] ] = $redirect['to'];
		}
	}
	return $map;
}

/**
 * Checks the whole pack, for the administrators' notice: the manifest, every file the theme reads, the sizes the
 * manifest records, the number of pages per language, and the two special pages of each language.
 *
 * @return string[] Problems, empty when the pack is complete.
 */
function afoideli_pack_health() {
	static $checked = false;
	if ( $checked ) {
		return afoideli_pack_problems();
	}
	$checked = true;

	$manifest = afoideli_manifest();
	if ( null === $manifest ) {
		return afoideli_pack_problems();
	}

	$dir = afoideli_data_dir();
	foreach ( $manifest['files'] as $name => $info ) {
		if ( ! is_string( $name ) || ! preg_match( '/^[A-Za-z0-9._-]+$/', $name ) || ! is_array( $info ) || ! isset( $info['bytes'] ) ) {
			continue;
		}
		$path = $dir . '/' . $name;
		if ( ! is_file( $path ) ) {
			/* translators: %s: a file of the theme's data folder. */
			afoideli_pack_problem( sprintf( __( '%s is missing.', 'afoideli' ), 'data/' . $name ) );
		} elseif ( (int) $info['bytes'] !== filesize( $path ) ) {
			/* translators: %s: a file of the theme's data folder. */
			afoideli_pack_problem( sprintf( __( '%s does not have the size the manifest records: the upload is incomplete or damaged.', 'afoideli' ), 'data/' . $name ) );
		}
	}

	foreach ( $manifest['langs'] as $lang ) {
		$index = afoideli_index( 'pages-' . $lang );
		if ( null !== $index && isset( $manifest['counts'][ $lang ] ) && count( $index ) !== $manifest['counts'][ $lang ] ) {
			/* translators: %s: a file of the theme's data folder. */
			afoideli_pack_problem( sprintf( __( '%s does not list as many pages as the manifest records.', 'afoideli' ), 'data/pages-' . $lang . '.idx.php' ) );
		}
		foreach ( array( '/__frame', '/__not-found' ) as $special ) {
			if ( null === afoideli_pack_page( $lang, $special ) ) {
				/* translators: 1: a special page of the pack, 2: a language code. */
				afoideli_pack_problem( sprintf( __( 'The page %1$s of the language "%2$s" cannot be read.', 'afoideli' ), $special, $lang ) );
			}
		}
	}
	afoideli_index( 'frags' );
	return afoideli_pack_problems();
}
