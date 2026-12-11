<?php
/**
 * What the theme declares to WordPress, and the administrators' notice about the pack.
 *
 * Nothing is written to the database: no options, no rewrite rules (the router needs none), nothing on activation or
 * on switching away. The two menu locations are registered so that menus can be assigned, but this version does not
 * draw them: the site's own menu comes from the pack.
 *
 * @package afoideli
 */

defined( 'ABSPATH' ) || exit;

/**
 * Theme supports and menu locations.
 */
function afoideli_setup() {
	add_theme_support( 'title-tag' );
	add_theme_support( 'post-thumbnails' );
	add_theme_support( 'custom-logo' );
	add_theme_support( 'automatic-feed-links' );
	add_theme_support( 'html5', array( 'search-form', 'comment-form', 'comment-list', 'gallery', 'caption', 'style', 'script', 'navigation-widgets' ) );
	register_nav_menus(
		array(
			'header' => __( 'Header', 'afoideli' ),
			'footer' => __( 'Footer', 'afoideli' ),
		)
	);
}
add_action( 'after_setup_theme', 'afoideli_setup' );

/**
 * Tells administrators, on every screen of wp-admin, when the pack is missing or incomplete: the front end then shows
 * a plain page saying the site cannot be shown.
 */
function afoideli_admin_notice() {
	if ( ! current_user_can( 'switch_themes' ) ) {
		return;
	}
	$problems = afoideli_pack_health();
	if ( array() === $problems ) {
		return;
	}
	?>
<div class="notice notice-error">
	<p><strong><?php esc_html_e( 'Afoi Deli: the site\'s pages cannot be read.', 'afoideli' ); ?></strong> <?php esc_html_e( 'The theme\'s data folder is missing or incomplete, so visitors see a short notice instead of the site. Upload the theme\'s complete zip again (Appearance, Themes, Add New Theme, Upload Theme).', 'afoideli' ); ?></p>
	<ul style="list-style:disc;padding-left:1.5em">
		<?php foreach ( $problems as $problem ) : ?>
		<li><?php echo esc_html( $problem ); ?></li>
		<?php endforeach; ?>
	</ul>
</div>
	<?php
}
add_action( 'admin_notices', 'afoideli_admin_notice' );
