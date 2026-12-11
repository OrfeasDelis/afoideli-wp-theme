<?php
/**
 * Stylesheets and scripts (SPEC.md, sections 5, 6 and 8): the stylesheets the pack generated, in the record's order;
 * the theme's own sheet for WordPress's content on WordPress's pages; and the scripts of assets/js (generated logic
 * first, then core.js), deferred, only when those files exist. Every address carries the pack's commit and the file's
 * time, so that neither browsers nor page caches keep a file older than the theme installed.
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

	if ( 'wp' === afoideli_page_kind() && is_file( $dir . '/assets/css/wp-content.css' ) ) {
		wp_enqueue_style( 'afoideli-wp-content', $uri . '/assets/css/wp-content.css', $handles, afoideli_asset_version( 'assets/css/wp-content.css' ) );
	}
	if ( is_admin_bar_showing() && is_file( $dir . '/assets/css/admin-bar.css' ) ) {
		wp_enqueue_style( 'afoideli-admin-bar', $uri . '/assets/css/admin-bar.css', array_merge( array( 'admin-bar' ), $handles ), afoideli_asset_version( 'assets/css/admin-bar.css' ) );
	}

	// Generated logic first (window.AFD.lib), in name order, then the frame's behaviour; all deferred, so they run in
	// this order once the page, the JSON blocks included, is parsed.
	$scripts = glob( $dir . '/assets/js/gen/*.js' );
	$scripts = is_array( $scripts ) ? $scripts : array();
	sort( $scripts, SORT_STRING );
	if ( is_file( $dir . '/assets/js/core.js' ) ) {
		$scripts[] = $dir . '/assets/js/core.js';
	}
	$deps = array();
	foreach ( $scripts as $path ) {
		$file   = substr( $path, strlen( $dir ) + 1 );
		$name   = basename( $file, '.js' );
		$handle = str_starts_with( $file, 'assets/js/gen/' ) ? 'afoideli-gen-' . sanitize_key( $name ) : 'afoideli-' . sanitize_key( $name );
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
