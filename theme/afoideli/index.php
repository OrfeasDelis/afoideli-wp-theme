<?php
/**
 * The last template of WordPress's hierarchy: lists of posts (the posts page, archives) in the site's frame. A pack
 * page that reached it (a plugin that changed the template) is printed as a pack page.
 *
 * @package afoideli
 */

defined( 'ABSPATH' ) || exit;

if ( 'wp' !== afoideli_page_kind() ) {
	require __DIR__ . '/views/pack-page.php';
	return;
}

get_header();
afoideli_wp_hero( afoideli_wp_view_title() );
afoideli_wp_list();
get_footer();
