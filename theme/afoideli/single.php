<?php
/**
 * A WordPress post (or another single entry) in the site's frame: the page hero with the date as its kicker, the
 * featured image if any, then the content in the page's column.
 *
 * @package afoideli
 */

defined( 'ABSPATH' ) || exit;

get_header();
while ( have_posts() ) :
	the_post();
	afoideli_wp_hero( get_the_title(), get_the_date(), has_excerpt() ? wp_strip_all_tags( get_the_excerpt() ) : '' );
	?>
<div class="ad-wrap"><article <?php post_class( 'afoideli-wp' ); ?>>
	<?php
	if ( has_post_thumbnail() ) {
		echo '<figure class="afoideli-wp-thumb">';
		the_post_thumbnail( 'large' );
		echo '</figure>';
	}
	the_content();
	wp_link_pages();
	?>
</article></div>
	<?php
endwhile;
get_footer();
