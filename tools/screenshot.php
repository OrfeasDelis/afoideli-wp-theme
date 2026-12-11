<?php
/**
 * Draws the theme's screenshot (theme/afoideli/screenshot.png, 1200 by 900) with GD: the site's paper ground and the
 * name in ink, in the site's typeface when a TrueType copy of it is given.
 *
 *   php tools/screenshot.php [path/to/Manrope.ttf]
 *
 * The site ships Manrope as WOFF2 only (design-system/vendor/fonts in afoideli-web), which GD cannot read; a TrueType
 * copy can be made with fontTools (`TTFont("Manrope-500.woff2")`, flavor None, save). Without one, GD's own font is
 * used, scaled up.
 *
 * @package afoideli
 */

if ( PHP_SAPI !== 'cli' ) {
	exit( 1 );
}

$width  = 1200;
$height = 900;
$image  = imagecreatetruecolor( $width, $height );
$paper  = imagecolorallocate( $image, 0xee, 0xe9, 0xdf ); // --paper.
$ink    = imagecolorallocate( $image, 0x1d, 0x1c, 0x19 ); // --ink.
$muted  = imagecolorallocate( $image, 0x6a, 0x63, 0x5a ); // --muted.
imagefilledrectangle( $image, 0, 0, $width, $height, $paper );

$font = $argv[1] ?? '';
if ( '' !== $font && is_file( $font ) ) {
	// The kicker, the name in two lines, and a hairline under them, at the left margin of the site's page hero.
	$x = 96;
	imagettftext( $image, 15, 0, $x, 330, $muted, $font, 'A F O I   D E L I' );
	imagettftext( $image, 92, 0, $x - 6, 470, $ink, $font, 'Floor + Bath' );
	imagettftext( $image, 30, 0, $x, 560, $ink, $font, 'Afoi Deli · Athens' );
	imagefilledrectangle( $image, $x, 610, $x + 64, 611, $ink );
} else {
	// GD's own bitmap font (9 by 15 pixels), drawn small and scaled up.
	$text  = 'Afoi Deli Floor + Bath';
	$small = imagecreatetruecolor( strlen( $text ) * 9, 15 );
	imagefilledrectangle( $small, 0, 0, strlen( $text ) * 9, 15, imagecolorallocate( $small, 0xee, 0xe9, 0xdf ) );
	imagestring( $small, 5, 0, 0, $text, imagecolorallocate( $small, 0x1d, 0x1c, 0x19 ) );
	imagecopyresized( $image, $small, 96, 380, 0, 0, strlen( $text ) * 9 * 5, 75, strlen( $text ) * 9, 15 );
}

$out = dirname( __DIR__ ) . '/theme/afoideli/screenshot.png';
imagepng( $image, $out, 9 );
echo $out, PHP_EOL;
