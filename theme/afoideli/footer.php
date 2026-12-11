<?php
/**
 * The end of WordPress's own pages: the frame's </main> and its post (the footer), then the scripts' data.
 *
 * @package afoideli
 */

defined( 'ABSPATH' ) || exit;

$afoideli_frame = afoideli_frame();
?></main><?php
// The pack's own template, printed through afoideli_render() only (SPEC.md, section 10).
echo afoideli_render( $afoideli_frame['post'] ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped
afoideli_print_data( $afoideli_frame, null );
wp_footer();
?>
</body>
</html>
