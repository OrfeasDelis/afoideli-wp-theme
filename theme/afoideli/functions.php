<?php
/**
 * Afoi Deli Floor + Bath: loads the theme's parts from inc/.
 *
 * The site's pages come from the pack in data/ (SPEC.md, section 3); inc/router.php decides which requests are pack
 * pages, views/pack-page.php prints them, and the templates at the theme's root print WordPress's own pages in the
 * site's frame. Nothing here writes to the database.
 *
 * @package afoideli
 */

defined( 'ABSPATH' ) || exit;

foreach ( array( 'pack', 'render', 'router', 'head', 'enqueue', 'frame', 'setup', 'compat' ) as $afoideli_part ) {
	require_once __DIR__ . '/inc/' . $afoideli_part . '.php';
}
unset( $afoideli_part );
