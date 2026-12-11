<?php
/**
 * The head of the pack's pages (SPEC.md, section 6): the record's title, description, canonical, hreflang alternates
 * and Open Graph tags, each value escaped; robots by the pack's stage through wp_robots; and wp_head() without what
 * WordPress prints for its own content (its canonical, shortlink and feed links, the block library, global styles
 * and their font faces, the emoji script). WordPress's own pages keep all of it.
 *
 * @package afoideli
 */

defined( 'ABSPATH' ) || exit;

/**
 * Takes WordPress's own head output off a pack page (or the Not found page). Runs once, before wp_head().
 */
function afoideli_prepare_pack_head() {
	static $done = false;
	if ( $done ) {
		return;
	}
	$done = true;

	remove_action( 'wp_head', 'rel_canonical' );
	remove_action( 'wp_head', 'wp_shortlink_wp_head', 10 );
	remove_action( 'template_redirect', 'wp_shortlink_header', 11 );
	remove_action( 'wp_head', 'feed_links', 2 );
	remove_action( 'wp_head', 'feed_links_extra', 3 );
	remove_action( 'wp_head', 'print_emoji_detection_script', 7 );
	remove_action( 'wp_enqueue_scripts', 'wp_enqueue_emoji_styles' );
	remove_action( 'wp_print_styles', 'print_emoji_styles' );
	remove_action( 'wp_footer', 'wp_enqueue_global_styles', 1 );
	remove_action( 'wp_footer', 'wp_enqueue_stored_styles', 1 );
	// The font faces of global styles (the Font Library): the pack's own stylesheet brings the site's fonts.
	remove_action( 'wp_head', 'wp_print_font_faces', 50 );
	add_action( 'wp_enqueue_scripts', 'afoideli_dequeue_block_styles', 100 );
}

/**
 * The block library, global styles and the classic theme's block styles are not loaded on the pack's pages.
 */
function afoideli_dequeue_block_styles() {
	if ( null === afoideli_page() ) {
		return;
	}
	foreach ( array( 'wp-block-library', 'wp-block-library-theme', 'classic-theme-styles', 'global-styles', 'wp-global-styles-placeholder', 'wp-block-styles-placeholder', 'core-block-supports', 'core-block-supports-duotone' ) as $handle ) {
		wp_dequeue_style( $handle );
	}
}

/**
 * WordPress 6.9 and later buffer a classic theme's whole page to move late block styles into the head. A pack page
 * has no blocks, so the buffer is only kept there when a plugin asked for it.
 *
 * @param bool $buffer Whether to buffer the page.
 * @return bool
 */
function afoideli_output_buffer( $buffer ) {
	if ( null === afoideli_page() ) {
		return $buffer;
	}
	return has_filter( 'wp_template_enhancement_output_buffer' ) || has_action( 'wp_finalized_template_enhancement_output_buffer' );
}
add_filter( 'wp_should_output_buffer_template_for_enhancement', 'afoideli_output_buffer', 100 );

/**
 * The title of a pack page is the record's.
 *
 * @param string $title The title so far ("" lets WordPress build its own).
 * @return string Escaped title.
 */
function afoideli_document_title( $title ) {
	$record = afoideli_page();
	if ( null !== $record && isset( $record['head']['title'] ) && is_string( $record['head']['title'] ) && '' !== $record['head']['title'] ) {
		return esc_html( $record['head']['title'] );
	}
	return $title;
}
add_filter( 'pre_get_document_title', 'afoideli_document_title', 99 );

/**
 * Robots by the pack's stage: noindex, nofollow on the pack's pages whenever it is not "production".
 *
 * @param array $robots The directives WordPress would print.
 * @return array
 */
function afoideli_robots( $robots ) {
	if ( null === afoideli_page() || 'production' === afoideli_stage() ) {
		return $robots;
	}
	return array(
		'noindex'  => true,
		'nofollow' => true,
	);
}
add_filter( 'wp_robots', 'afoideli_robots', 99 );

/**
 * Prints the record's description, canonical, alternates and Open Graph tags. Values are site paths and plain text
 * (SPEC.md, section 3); paths become WordPress addresses and everything is escaped. The Not found page prints no
 * canonical and no alternates.
 */
function afoideli_head_tags() {
	$record = afoideli_page();
	if ( null === $record ) {
		return;
	}
	$head = $record['head'];

	if ( isset( $head['description'] ) && is_string( $head['description'] ) && '' !== $head['description'] ) {
		printf( '<meta name="description" content="%s">' . "\n", esc_attr( $head['description'] ) );
	}
	if ( 'pack' === afoideli_page_kind() ) {
		if ( isset( $head['canonical'] ) && is_string( $head['canonical'] ) && '' !== $head['canonical'] ) {
			printf( '<link rel="canonical" href="%s">' . "\n", esc_url( afoideli_head_value( $head['canonical'] ) ) );
		}
		foreach ( isset( $head['alternates'] ) && is_array( $head['alternates'] ) ? $head['alternates'] : array() as $hreflang => $path ) {
			if ( is_string( $hreflang ) && is_string( $path ) && preg_match( '/^(?:x-default|[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*)$/', $hreflang ) ) {
				printf( '<link rel="alternate" hreflang="%s" href="%s">' . "\n", esc_attr( $hreflang ), esc_url( afoideli_head_value( $path ) ) );
			}
		}
	}
	foreach ( isset( $head['og'] ) && is_array( $head['og'] ) ? $head['og'] : array() as $property => $values ) {
		if ( ! is_string( $property ) || ! preg_match( '/^[a-z]+:[A-Za-z0-9_:.-]+$/', $property ) ) {
			continue;
		}
		$attribute = preg_match( '/^(?:og|article|book|profile|product|music|video|fb):/', $property ) ? 'property' : 'name';
		foreach ( is_array( $values ) ? $values : array( $values ) as $value ) {
			if ( is_scalar( $value ) && '' !== (string) $value ) {
				printf( '<meta %s="%s" content="%s">' . "\n", esc_attr( $attribute ), esc_attr( $property ), esc_attr( afoideli_head_value( $value ) ) );
			}
		}
	}
}
add_action( 'wp_head', 'afoideli_head_tags', 2 );

/**
 * Preloads: the fonts the site preloads (manifest.fonts) on every page of the theme, and the record's own preloads on
 * a pack page, through WordPress's wp_preload_resources.
 *
 * @param array $resources The preloads so far.
 * @return array
 */
function afoideli_preloads( $resources ) {
	if ( is_admin() || ! afoideli_pack_ready() ) {
		return $resources;
	}
	$types = array(
		'woff2' => 'font/woff2',
		'woff'  => 'font/woff',
		'ttf'   => 'font/ttf',
		'otf'   => 'font/otf',
	);
	foreach ( (array) afoideli_manifest_value( 'fonts', array() ) as $font ) {
		$extension = strtolower( pathinfo( $font, PATHINFO_EXTENSION ) );
		// The address must equal the one the stylesheet asks for, so it carries no version.
		$resources[] = array(
			'href'        => get_template_directory_uri() . '/' . $font,
			'as'          => 'font',
			'type'        => isset( $types[ $extension ] ) ? $types[ $extension ] : 'font/woff2',
			'crossorigin' => 'anonymous',
		);
	}

	$record = afoideli_page();
	foreach ( null !== $record && isset( $record['head']['preload'] ) && is_array( $record['head']['preload'] ) ? $record['head']['preload'] : array() as $preload ) {
		if ( ! is_array( $preload ) || ! isset( $preload['href'], $preload['as'] ) || ! in_array( $preload['as'], array( 'image', 'font', 'style', 'script', 'fetch' ), true ) ) {
			continue;
		}
		$resource = array(
			'href' => afoideli_head_value( $preload['href'] ),
			'as'   => $preload['as'],
		);
		foreach ( array( 'type', 'crossorigin', 'media', 'fetchpriority' ) as $name ) {
			if ( isset( $preload[ $name ] ) && is_string( $preload[ $name ] ) ) {
				$resource[ $name ] = $preload[ $name ];
			}
		}
		$resources[] = $resource;
	}
	return $resources;
}
add_filter( 'wp_preload_resources', 'afoideli_preloads' );
