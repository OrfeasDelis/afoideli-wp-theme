<?php
/**
 * WordPress's front page, when WordPress answers the home address itself (a query of its own such as ?paged=2): the
 * site's Home from the pack stays the front page. A preview of a page set as the front page shows that page instead.
 *
 * @package afoideli
 */

defined( 'ABSPATH' ) || exit;

if ( ! is_preview() && ( 'pack' === afoideli_page_kind() || null !== afoideli_use_record( '/', 'pack' ) ) ) {
	require __DIR__ . '/views/pack-page.php';
	return;
}
require __DIR__ . ( is_page() ? '/page.php' : '/index.php' );
