<?php
/**
 * What WordPress cannot find: the site's Not found page (/__not-found of the request's language), with status 404.
 * inc/router.php made it the current page before any template; if it cannot be read, a plain Not found page stands in.
 *
 * @package afoideli
 */

defined( 'ABSPATH' ) || exit;

if ( 'not-found' !== afoideli_page_kind() && null === afoideli_use_record( '/__not-found', 'not-found' ) ) {
	afoideli_unavailable( 404 );
}
require __DIR__ . '/views/pack-page.php';
