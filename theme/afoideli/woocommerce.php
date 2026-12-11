<?php
/**
 * WooCommerce's pages (shop, product, cart…) in the site's frame, through woocommerce_content(). Untested here:
 * WooCommerce is not installed on the test WordPress.
 *
 * @package afoideli
 */

defined( 'ABSPATH' ) || exit;

get_header();
?>
<div class="ad-wrap"><div class="afoideli-wp afoideli-woocommerce">
<?php
if ( function_exists( 'woocommerce_content' ) ) {
	woocommerce_content();
}
?>
</div></div>
<?php
get_footer();
