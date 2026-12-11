<?php
/**
 * A page of the pack, or the site's Not found page (SPEC.md, section 6): the record printed in the site's order.
 * <html> takes the pack's language (the stylesheets rely on lang="el") and the manifest's class; the head is
 * WordPress's, with the record's tags (inc/head.php); the body is pre, main and post, then the scripts' data.
 *
 * @package afoideli
 */

defined( 'ABSPATH' ) || exit;

$afoideli_record = afoideli_page();
if ( null === $afoideli_record ) {
	afoideli_unavailable( 503 );
}
afoideli_prepare_pack_head();
?><!DOCTYPE html>
<html lang="<?php echo esc_attr( $afoideli_record['lang'] ); ?>" class="<?php echo esc_attr( afoideli_html_class() ); ?>">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<?php wp_head(); ?>
</head>
<body <?php body_class(); ?>><?php
wp_body_open();
// The pack's own templates, printed through afoideli_render() only (SPEC.md, section 10).
echo afoideli_render( $afoideli_record['pre'] ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped
echo afoideli_render( $afoideli_record['main'] ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped
echo afoideli_render( $afoideli_record['post'] ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped
afoideli_print_data( $afoideli_record, $afoideli_record['key'] );
wp_footer();
?>
</body>
</html>
