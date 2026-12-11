<?php
/**
 * WordPress's own pages in the site's frame (SPEC.md, section 6, step 4): the language's /__frame gives the header and
 * the footer; the page's title and content are set the way the site sets a page of text (its /credits page: the page
 * hero with the breadcrumb, then the content in the page's column), and assets/css/wp-content.css styles what the block
 * editor writes.
 *
 * @package afoideli
 */

defined( 'ABSPATH' ) || exit;

/**
 * The frame of the request's language, with its fragments resolved. Without it WordPress's pages cannot be printed in
 * the site's frame, and the visitor gets the plain page of afoideli_unavailable() instead.
 *
 * @return array The /__frame record.
 */
function afoideli_frame() {
	static $frame = null;
	if ( null === $frame ) {
		$frame = afoideli_pack_page( afoideli_lang(), '/__frame' );
		if ( null === $frame ) {
			afoideli_unavailable( 503 );
		}
		// The frame's main is the opening tag only; footer.php closes it. An empty element is taken as its opening tag.
		$frame['main'] = (string) preg_replace( '#\s*</main>\s*$#', '', $frame['main'] );
	}
	return $frame;
}

/**
 * Prints the page hero of a WordPress page as the site's PageHero prints it (components/templates/PageHero.tsx): the
 * breadcrumb (Home, then the page), then the title. With a kicker it takes the three-part grid the site gives a page
 * with one (its Credits page: kicker, title, deck); without, the stack the site gives its page of running text (its
 * Privacy page: title, then the deck under it), the arrangement that holds on a phone.
 *
 * @param string $title  The title, HTML allowed in a post title (it is filtered with wp_kses_post()).
 * @param string $kicker A short label over the title (plain text), or "".
 * @param string $deck   A short text beside or under the title (plain text), or "".
 */
function afoideli_wp_hero( $title, $kicker = '', $deck = '' ) {
	$lang    = afoideli_lang();
	$home    = afoideli_url( 'en' === $lang ? '/en' : '/' );
	$title   = wp_kses_post( $title );
	$grid    = '' !== $kicker;
	$section = $grid ? 'page-hero fb-page-hero' : 'contact-intro fb-page-hero fb-page-hero--stack';
	$inner   = $grid ? 'page-hero-grid fb-page-hero__grid' : 'fb-page-hero__stack';
	?>
<section class="<?php echo esc_attr( $section ); ?>"><div class="shell"><nav class="crumb" aria-label="<?php echo esc_attr( afoideli_word( $lang, 'site.shell.breadcrumb', 'en' === $lang ? 'Breadcrumb' : 'Διαδρομή πλοήγησης' ) ); ?>"><ol><li class="crumb-parent"><a href="<?php echo esc_url( $home ); ?>"><?php echo esc_html( afoideli_word( $lang, 'site.common.home', 'en' === $lang ? 'Home' : 'Αρχική' ) ); ?></a></li><li aria-current="page"><span><?php echo $title; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- filtered above. ?></span></li></ol></nav><div class="<?php echo esc_attr( $inner ); ?>">
	<?php if ( $grid ) : ?>
<p class="kicker"><?php echo esc_html( $kicker ); ?></p>
	<?php endif; ?>
<h1><?php echo $title; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- filtered above. ?></h1>
	<?php if ( '' !== $deck ) : ?>
<div class="fb-page-hero__deck"><p><?php echo esc_html( $deck ); ?></p></div>
	<?php endif; ?>
</div></div></section>
	<?php
}

/**
 * The title of the WordPress view being shown (an archive, the posts page, a search), for its hero.
 *
 * @return string
 */
function afoideli_wp_view_title() {
	if ( is_home() && ! is_front_page() ) {
		return single_post_title( '', false );
	}
	if ( is_archive() ) {
		return get_the_archive_title();
	}
	if ( is_search() ) {
		return get_search_query();
	}
	return get_bloginfo( 'name' );
}

/**
 * Prints the posts of the current WordPress query as a list: date, title as a link, excerpt; then the pagination.
 */
function afoideli_wp_list() {
	?>
<div class="ad-wrap"><div class="afoideli-wp afoideli-wp--list">
	<?php
	if ( have_posts() ) {
		while ( have_posts() ) {
			the_post();
			?>
<article <?php post_class( 'afoideli-wp-entry' ); ?>>
<p class="kicker"><time datetime="<?php echo esc_attr( get_the_date( DATE_W3C ) ); ?>"><?php echo esc_html( get_the_date() ); ?></time></p>
<h2 class="ad-h3"><a href="<?php the_permalink(); ?>"><?php the_title(); ?></a></h2>
<div class="afoideli-wp-excerpt"><?php the_excerpt(); ?></div>
</article>
			<?php
		}
		the_posts_pagination();
	}
	?>
</div></div>
	<?php
}
