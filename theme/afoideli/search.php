<?php
/**
 * WordPress's search (?s=) goes to the site's search page in the request's language, with the words as its q.
 * inc/router.php redirects before any template; this stands in if a plugin brought the request here anyway.
 *
 * @package afoideli
 */

defined( 'ABSPATH' ) || exit;

afoideli_search_redirect();

// Without the pack there is no site search page: WordPress's results, in the frame.
require __DIR__ . '/index.php';
