<?php
/**
 * Plugins the live site may run. Each measure acts only when its plugin is active and only on the pack's pages (and the
 * site's Not found page), through an API the plugin documents; where the right API is not certain there is a note and
 * no code. NONE OF THIS IS TESTED HERE: Yoast SEO, WPML and WP Rocket are licensed and WooCommerce is not installed on
 * the test WordPress. Try each on a copy of the live site before relying on it. To undo a measure, delete its block.
 *
 * @package afoideli
 */

defined( 'ABSPATH' ) || exit;

/*
 * Yoast SEO, UNTESTED. The pack page prints its own title, description, canonical, alternates and Open Graph tags, so
 * Yoast's would repeat them with values made for an empty WordPress query. Measure: Yoast's documented filter
 * `wpseo_frontend_presenter_classes` (Yoast 14.0 and later) returns no presenters on pack pages. Yoast also takes
 * WordPress's own title tag off wp_head (its Title presenter prints the title instead), so on pack pages the core
 * title tag is put back, and it prints the record's title. The robots tag stays WordPress's: Yoast leaves wp_robots
 * in place.
 */
if ( defined( 'WPSEO_VERSION' ) ) {
	add_filter(
		'wpseo_frontend_presenter_classes',
		static function ( $presenters ) {
			return null !== afoideli_page() ? array() : $presenters;
		},
		100
	);
	add_action(
		'wp_head',
		static function () {
			if ( null !== afoideli_page() && current_theme_supports( 'title-tag' ) && false === has_action( 'wp_head', '_wp_render_title_tag' ) ) {
				add_action( 'wp_head', '_wp_render_title_tag', 1 );
			}
		},
		0
	);
}

/*
 * WooCommerce, UNTESTED (not installed on the test WordPress). Measures: the theme declares WooCommerce support, and
 * woocommerce.php wraps woocommerce_content() in the site's frame; on pack pages WooCommerce's documented filter
 * `woocommerce_enqueue_styles` returns no stylesheets, so its general styles do not restyle the site's pages. Its
 * scripts (cart fragments) are left alone.
 */
if ( class_exists( 'WooCommerce' ) ) {
	add_action(
		'after_setup_theme',
		static function () {
			add_theme_support( 'woocommerce' );
		}
	);
	add_filter(
		'woocommerce_enqueue_styles',
		static function ( $styles ) {
			return null !== afoideli_page() ? array() : $styles;
		}
	);
}

/*
 * WPML (defined( 'ICL_SITEPRESS_VERSION' )), UNTESTED: a note, no code. The router reads the home option as stored, so
 * the site's addresses never take WPML's language folder twice, and the pack carries both languages with its own
 * hreflang alternates. Whether WPML adds alternates or a language switcher of its own to pack pages, and which of its
 * filters silences them, must be checked on a copy of the live site.
 *
 * WP Rocket (defined( 'WP_ROCKET_VERSION' )), UNTESTED: a note, no code. Its page cache keeps pack pages like any other
 * page: after uploading a new zip, clear its cache so that pages and their versioned stylesheet and script addresses
 * are served fresh. With "Delay JavaScript execution" on, the site's scripts wait for the visitor's first action, which
 * they tolerate (nothing changes before the visitor acts); the JSON blocks are not JavaScript.
 */
