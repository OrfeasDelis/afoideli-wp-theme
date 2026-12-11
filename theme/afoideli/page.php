<?php
/**
 * A WordPress page in the site's frame, set as the site sets a page of text: the page hero (breadcrumb, title, the
 * excerpt as its deck), then the content in the page's column.
 *
 * @package afoideli
 */

defined( 'ABSPATH' ) || exit;

get_header();
while ( have_posts() ) :
	the_post();
	afoideli_wp_hero( get_the_title(), '', has_excerpt() ? wp_strip_all_tags( get_the_excerpt() ) : '' );
	?>
<div class="ad-wrap"><div <?php post_class( 'afoideli-wp' ); ?>>
	<?php
	the_content();
	wp_link_pages();
	?>
</div></div>
	<?php
endwhile;
get_footer();
