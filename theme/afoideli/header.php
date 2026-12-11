<?php
/**
 * The opening of WordPress's own pages: the site's frame (/__frame of the page's language) up to its opening <main>.
 *
 * @package afoideli
 */

defined( 'ABSPATH' ) || exit;

$afoideli_frame = afoideli_frame();
?><!DOCTYPE html>
<html lang="<?php echo esc_attr( afoideli_lang() ); ?>" class="<?php echo esc_attr( afoideli_html_class() ); ?>">
<head>
<meta charset="<?php bloginfo( 'charset' ); ?>">
<meta name="viewport" content="width=device-width, initial-scale=1">
<?php wp_head(); ?>
</head>
<body <?php body_class(); ?>><?php
wp_body_open();
// The pack's own templates, printed through afoideli_render() only (SPEC.md, section 10).
echo afoideli_render( $afoideli_frame['pre'] ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped
echo afoideli_render( $afoideli_frame['main'] ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped
