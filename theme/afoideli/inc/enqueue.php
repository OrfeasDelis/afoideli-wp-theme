<?php
/**
 * Stylesheets and scripts (SPEC.md, sections 5, 6 and 8): the stylesheets the pack generated, in the record's order;
 * the theme's own sheet for WordPress's content on WordPress's pages; and the scripts of assets/js as the scripts map
 * lists them (assets/js/scripts.json, or the manifest's "scripts"; without one, generated logic first, then core.js),
 * deferred, only when those files exist. Every address carries the pack's commit and the file's time, so that neither
 * browsers nor page caches keep a file older than the theme installed.
 *
 * @package afoideli
 */

defined( 'ABSPATH' ) || exit;

/**
 * A version for a theme file: the pack's commit (8 characters) and the file's modification time.
 *
 * @param string $file Path relative to the theme.
 * @return string
 */
function afoideli_asset_version( $file ) {
	$path = get_template_directory() . '/' . $file;
	$time = is_file( $path ) ? filemtime( $path ) : false;
	$base = afoideli_version();
	return ( '' === $base ? 'x' : $base ) . '-' . ( false === $time ? '0' : base_convert( (string) $time, 10, 36 ) );
}

/**
 * The scripts map (SPEC.md, section 8): assets/js/scripts.json, written with the scripts, or else the manifest's
 * "scripts". { "core": [files], "islands": { "<Name>": [files] }, "keys": { "<key>": [files] } }, files relative to
 * assets/js. Null when there is neither.
 *
 * @return array|null [ core, islands, keys ]
 */
function afoideli_scripts_map() {
	static $map = false;
	if ( false !== $map ) {
		return $map;
	}
	$map  = null;
	$file = get_template_directory() . '/assets/js/scripts.json';
	// phpcs:ignore WordPress.WP.AlternativeFunctions.file_get_contents_file_get_contents -- a local file of the theme.
	$data = is_file( $file ) ? afoideli_json_decode( file_get_contents( $file ), true ) : null;
	if ( ! is_array( $data ) ) {
		$data = afoideli_manifest_value( 'scripts', null );
	}
	if ( ! is_array( $data ) ) {
		return null;
	}
	$files = static function ( $list ) {
		return is_array( $list ) ? array_values( array_filter( $list, 'is_string' ) ) : array();
	};
	$map = array(
		'core'    => isset( $data['core'] ) ? $files( $data['core'] ) : array(),
		'islands' => isset( $data['islands'] ) && is_array( $data['islands'] ) ? array_map( $files, $data['islands'] ) : array(),
		'keys'    => isset( $data['keys'] ) && is_array( $data['keys'] ) ? array_map( $files, $data['keys'] ) : array(),
	);
	return $map;
}

/**
 * The script files of the current page, relative to assets/js, in order and once each: with a scripts map, its core
 * files, then the files of each island the record holds and of the record's key, in the map's order; without one,
 * assets/js/gen/*.js in name order, then core.js. Files that do not exist are skipped when they are enqueued.
 *
 * @param array|null $record The pack page's record, or the frame's on WordPress's own pages.
 * @return string[]
 */
function afoideli_script_files( $record ) {
	$map = afoideli_scripts_map();
	if ( null === $map ) {
		$dir   = get_template_directory() . '/assets/js/';
		$found = glob( $dir . 'gen/*.js' );
		$found = is_array( $found ) ? $found : array();
		sort( $found, SORT_STRING );
		$files = array_map(
			static function ( $path ) use ( $dir ) {
				return substr( $path, strlen( $dir ) );
			},
			$found
		);
		$files[] = 'core.js';
		return $files;
	}
	$files   = $map['core'];
	$islands = null !== $record && isset( $record['islands'] ) && $record['islands'] instanceof \stdClass ? array_keys( get_object_vars( $record['islands'] ) ) : array();
	foreach ( $map['islands'] as $name => $list ) {
		if ( in_array( (string) $name, $islands, true ) ) {
			$files = array_merge( $files, $list );
		}
	}
	if ( null !== $record && isset( $map['keys'][ $record['key'] ] ) ) {
		$files = array_merge( $files, $map['keys'][ $record['key'] ] );
	}
	return array_values( array_unique( $files ) );
}

/**
 * The record whose stylesheets the current page uses: the pack page's, or the frame's on WordPress's own pages.
 *
 * @return array|null
 */
function afoideli_style_record() {
	$record = afoideli_page();
	if ( null !== $record ) {
		return $record;
	}
	return afoideli_pack_page( afoideli_lang(), '/__frame' );
}

/**
 * Enqueues the theme's stylesheets and scripts.
 */
function afoideli_enqueue() {
	if ( ! afoideli_pack_ready() ) {
		return;
	}
	$dir    = get_template_directory();
	$uri    = get_template_directory_uri();
	$sheets = (array) afoideli_manifest_value( 'css', array() );
	$record = afoideli_style_record();
	$ids    = null !== $record && array() !== $record['css'] ? $record['css'] : array_keys( $sheets );

	$handles = array();
	foreach ( $ids as $id ) {
		if ( isset( $sheets[ $id ] ) && is_file( $dir . '/' . $sheets[ $id ] ) ) {
			$handle = 'afoideli-' . $id;
			wp_enqueue_style( $handle, $uri . '/' . $sheets[ $id ], $handles, afoideli_asset_version( $sheets[ $id ] ) );
			$handles[] = $handle;
		}
	}

	wp_enqueue_style( 'afoideli-menu', $uri . '/assets/css/menu.css', $handles, afoideli_asset_version( 'assets/css/menu.css' ) );

	if ( null !== $record && '/contact' === $record['key'] ) {
		wp_enqueue_style( 'afoideli-contact', $uri . '/assets/css/contact.css', array( 'afoideli-menu' ), afoideli_asset_version( 'assets/css/contact.css' ) );
	}

	if ( null !== $record && '/' === $record['key'] ) {
		wp_enqueue_style( 'afoideli-home', $uri . '/assets/css/home.css', $handles, afoideli_asset_version( 'assets/css/home.css' ) );
	}

	if ( 'wp' === afoideli_page_kind() && is_file( $dir . '/assets/css/wp-content.css' ) ) {
		wp_enqueue_style( 'afoideli-wp-content', $uri . '/assets/css/wp-content.css', $handles, afoideli_asset_version( 'assets/css/wp-content.css' ) );
	}
	if ( is_admin_bar_showing() && is_file( $dir . '/assets/css/admin-bar.css' ) ) {
		wp_enqueue_style( 'afoideli-admin-bar', $uri . '/assets/css/admin-bar.css', array_merge( array( 'admin-bar' ), $handles ), afoideli_asset_version( 'assets/css/admin-bar.css' ) );
	}

	// The scripts, all deferred so that they run in this order once the page, the JSON blocks included, is parsed: the
	// scripts map's core files on every page, then those of the islands the record holds and of its key; without a
	// map, the generated logic (window.AFD.lib) in name order, then core.js.
	$deps = array();
	foreach ( afoideli_script_files( $record ) as $file ) {
		$path = afoideli_theme_file( $file, 'assets/js' );
		if ( null === $path || ! str_ends_with( $path, '.js' ) || ! is_file( $dir . '/' . $path ) ) {
			continue;
		}
		$name   = substr( $path, strlen( 'assets/js/' ), -3 );
		$handle = 'afoideli-' . sanitize_key( str_replace( '/', '-', $name ) );
		if ( wp_script_is( $handle, 'enqueued' ) ) {
			continue;
		}
		wp_enqueue_script(
			$handle,
			$uri . '/' . $path,
			$deps,
			afoideli_asset_version( $path ),
			array(
				'strategy'  => 'defer',
				'in_footer' => false,
			)
		);
		$deps[] = $handle;
	}

	/**
	 * The scripts a page family adds where a record has the islands for it (SPEC.md, section 8): the files, relative
	 * to the theme, that the current page needs. The theme loads them after core.js.
	 *
	 * @param string[]   $files  Paths such as "assets/js/collection.js".
	 * @param array|null $record The pack page's record, or null on WordPress's own pages.
	 */
	$family = apply_filters( 'afoideli_page_scripts', array(), afoideli_page() );
	foreach ( is_array( $family ) ? $family : array() as $file ) {
		$file = afoideli_theme_file( $file, 'assets/js' );
		if ( null !== $file && str_ends_with( $file, '.js' ) && is_file( $dir . '/' . $file ) ) {
			$handle = 'afoideli-page-' . sanitize_key( basename( $file, '.js' ) );
			wp_enqueue_script(
				$handle,
				$uri . '/' . $file,
				$deps,
				afoideli_asset_version( $file ),
				array(
					'strategy'  => 'defer',
					'in_footer' => false,
				)
			);
		}
	}
}
add_action( 'wp_enqueue_scripts', 'afoideli_enqueue', 20 );
