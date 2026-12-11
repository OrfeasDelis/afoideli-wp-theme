<?php
/**
 * Where enquiries go, set by the owner (inc/enquiry/mail.php, afoideli_enquiry_recipients()): the constant
 * AFOIDELI_ENQUIRY_TO in wp-config.php if it is defined; else the field this file adds under Settings, General; else the
 * site's administration email address. The field holds one to five addresses separated by commas, read as the Node site
 * reads ENQUIRY_TO; one that is not is refused with a message and the field keeps what it held. The theme writes nothing
 * itself: the option afoideli_enquiry_to exists only once the owner saves the field. Administrators are told, on the
 * dashboard and on Settings, General, when the setting in use cannot be sent to.
 *
 * @package afoideli
 */

defined( 'ABSPATH' ) || exit;

/**
 * Registers the field under Settings, General.
 */
function afoideli_enquiry_settings() {
	register_setting(
		'general',
		'afoideli_enquiry_to',
		array(
			'type'              => 'string',
			'sanitize_callback' => 'afoideli_enquiry_sanitize_to',
			'default'           => '',
			'show_in_rest'      => false,
		)
	);
	add_settings_field(
		'afoideli_enquiry_to',
		__( 'Enquiries go to', 'afoideli' ),
		'afoideli_enquiry_to_field',
		'general',
		'default',
		array( 'label_for' => 'afoideli_enquiry_to' )
	);
}
add_action( 'admin_init', 'afoideli_enquiry_settings' );

/**
 * The field's value as saved: the addresses trimmed and joined with ", ", or "" for none (then the administration
 * address). A value that is not one to five addresses is refused: the field keeps what it held.
 *
 * @param mixed $value The submitted value.
 * @return string
 */
function afoideli_enquiry_sanitize_to( $value ) {
	$value = is_string( $value ) ? $value : '';
	if ( '' === trim( $value ) ) {
		return '';
	}
	$list = afoideli_enquiry_mailable( afoideli_enquiry_parse_recipients( $value ) );
	if ( null === $list ) {
		add_settings_error( 'afoideli_enquiry_to', 'afoideli_enquiry_to', __( 'Enquiries go to: write one to five email addresses, such as name@example.com, separated by commas, each once. The previous value is kept.', 'afoideli' ) );
		$old = get_option( 'afoideli_enquiry_to', '' );
		return is_string( $old ) ? $old : '';
	}
	return implode( ', ', $list );
}

/**
 * Prints the field: the addresses, and where enquiries go now.
 */
function afoideli_enquiry_to_field() {
	$value    = get_option( 'afoideli_enquiry_to', '' );
	$constant = defined( 'AFOIDELI_ENQUIRY_TO' );
	?>
<input name="afoideli_enquiry_to" type="text" id="afoideli_enquiry_to" class="regular-text" value="<?php echo esc_attr( is_string( $value ) ? $value : '' ); ?>" <?php disabled( $constant ); ?> aria-describedby="afoideli-enquiry-to-description" />
<p class="description" id="afoideli-enquiry-to-description">
	<?php
	if ( $constant ) {
		esc_html_e( 'Set in wp-config.php (AFOIDELI_ENQUIRY_TO), which takes the place of this field.', 'afoideli' );
	} else {
		esc_html_e( 'One to five email addresses, separated by commas, that receive every enquiry sent from the site\'s forms. Empty: the Administration Email Address above.', 'afoideli' );
	}
	?>
</p>
	<?php
}

/**
 * Tells administrators, on the dashboard and on Settings, General, when enquiries cannot be sent: the setting in use
 * cannot be sent to, or the enquiry's lock cannot be kept. Reads only.
 */
function afoideli_enquiry_admin_notice() {
	if ( ! current_user_can( 'manage_options' ) ) {
		return;
	}
	$screen = function_exists( 'get_current_screen' ) ? get_current_screen() : null;
	if ( null === $screen || ! in_array( $screen->id, array( 'dashboard', 'options-general' ), true ) ) {
		return;
	}
	$lock = afoideli_enquiry_lock_problem();
	if ( null !== $lock ) {
		?>
<div class="notice notice-error">
	<p><strong><?php esc_html_e( 'Afoi Deli: enquiries cannot be sent.', 'afoideli' ); ?></strong>
		<?php
		if ( '' === $lock ) {
			esc_html_e( 'The uploads folder is not on this server, so the forms cannot keep the lock that lets them take one enquiry at a time. Set WP_TEMP_DIR in wp-config.php to a folder on this server that only WordPress can read.', 'afoideli' );
		} else {
			/* translators: %s: a folder on the server. */
			echo esc_html( sprintf( __( 'The forms keep a lock, which lets them take one enquiry at a time, in %s, and that folder cannot be used: it or its file is a link, belongs to another user of the server, is not a folder or file, or cannot be made or closed to other users. Delete it so that the site makes it again, or set WP_TEMP_DIR in wp-config.php to a folder on this server that only WordPress can read.', 'afoideli' ), $lock ) );
		}
		?>
		<?php esc_html_e( 'Until it is corrected, the site\'s forms tell visitors that the site is busy and give them the showrooms\' phones.', 'afoideli' ); ?></p>
</div>
		<?php
	}
	$recipients = afoideli_enquiry_recipients();
	if ( null !== $recipients['to'] ) {
		return;
	}
	$messages = array(
		'constant' => __( 'AFOIDELI_ENQUIRY_TO in wp-config.php is not one to five email addresses separated by commas.', 'afoideli' ),
		'option'   => __( 'The addresses under Settings, General, "Enquiries go to", cannot be read.', 'afoideli' ),
		'admin'    => __( 'The Administration Email Address is not an address the enquiries can be sent to.', 'afoideli' ),
	);
	?>
<div class="notice notice-error">
	<p><strong><?php esc_html_e( 'Afoi Deli: enquiries cannot be sent.', 'afoideli' ); ?></strong> <?php echo esc_html( $messages[ $recipients['source'] ] ); ?> <?php esc_html_e( 'Until it is corrected, the site\'s forms tell visitors that nothing was sent and give them the showrooms\' phones.', 'afoideli' ); ?></p>
</div>
	<?php
}
add_action( 'admin_notices', 'afoideli_enquiry_admin_notice' );

/** The headers a proxy or CDN in front of a site writes with the visitor's address. */
const AFOIDELI_ENQUIRY_FORWARDING = array( 'HTTP_X_FORWARDED_FOR', 'HTTP_FORWARDED', 'HTTP_X_REAL_IP', 'HTTP_CF_CONNECTING_IP', 'HTTP_TRUE_CLIENT_IP' );

/**
 * Whether a request shows the site reached through a proxy that the enquiry's limits do not see past: REMOTE_ADDR is a
 * private or loopback address, or a forwarding header is present, while nothing is hooked to
 * afoideli_enquiry_client_address. Never on a local preview (WP_ENVIRONMENT_TYPE local or development, or a home at
 * localhost, *.local or *.test), where REMOTE_ADDR is always the machine's own. Reads only.
 *
 * @param array  $server      $_SERVER, or what a test gives.
 * @param string $home        The site's home address.
 * @param string $environment wp_get_environment_type().
 * @param bool   $hooked      Whether something is hooked to afoideli_enquiry_client_address.
 * @return string|null What shows it ("REMOTE_ADDR 10.0.0.5", "X-Forwarded-For"), or null.
 */
function afoideli_enquiry_proxy_sign( $server, $home, $environment, $hooked ) {
	if ( $hooked || in_array( $environment, array( 'local', 'development' ), true ) ) {
		return null;
	}
	$host = strtolower( (string) wp_parse_url( $home, PHP_URL_HOST ) );
	if ( '' === $host || 'localhost' === $host || str_ends_with( $host, '.localhost' ) || str_ends_with( $host, '.local' ) || str_ends_with( $host, '.test' ) || '127.0.0.1' === $host || '[::1]' === $host ) {
		return null;
	}
	foreach ( AFOIDELI_ENQUIRY_FORWARDING as $header ) {
		if ( isset( $server[ $header ] ) && '' !== $server[ $header ] ) {
			return str_replace( '_', '-', ucwords( strtolower( substr( $header, 5 ) ), '_' ) );
		}
	}
	$remote = isset( $server['REMOTE_ADDR'] ) ? (string) $server['REMOTE_ADDR'] : '';
	if ( false !== filter_var( $remote, FILTER_VALIDATE_IP ) && false === filter_var( $remote, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE ) ) {
		return 'REMOTE_ADDR ' . $remote;
	}
	return null;
}

/**
 * Tells administrators, on the dashboard and on Settings, General, when their own request shows the site reached
 * through a proxy that the enquiry's limits count as one visitor (afoideli_enquiry_proxy_sign()). Stores nothing.
 */
function afoideli_enquiry_proxy_notice() {
	if ( ! current_user_can( 'manage_options' ) ) {
		return;
	}
	$screen = function_exists( 'get_current_screen' ) ? get_current_screen() : null;
	if ( null === $screen || ! in_array( $screen->id, array( 'dashboard', 'options-general' ), true ) ) {
		return;
	}
	$sign = afoideli_enquiry_proxy_sign( $_SERVER, home_url(), wp_get_environment_type(), false !== has_filter( 'afoideli_enquiry_client_address' ) ); // phpcs:ignore WordPress.Security.ValidatedSanitizedInput -- read, only a header's name or the address is printed, escaped.
	if ( null !== $sign ) {
		afoideli_enquiry_proxy_notice_print( $sign );
	}
}

/**
 * Prints the proxy notice.
 *
 * @param string $sign What shows the proxy.
 */
function afoideli_enquiry_proxy_notice_print( $sign ) {
	?>
<div class="notice notice-warning">
	<p><strong><?php esc_html_e( 'Afoi Deli: the enquiry forms may close for every visitor.', 'afoideli' ); ?></strong>
	<?php
	/* translators: %s: what shows the proxy, such as "X-Forwarded-For" or "REMOTE_ADDR 10.0.0.5". */
	echo esc_html( sprintf( __( 'This site is reached through a proxy or a CDN (%s): WordPress sees the proxy\'s address for every visitor, so the forms\' limits (5 enquiries in 10 minutes from one address) count all visitors as one, and the forms can close for everyone for up to a day.', 'afoideli' ), $sign ) );
	?>
	<?php esc_html_e( 'A developer must give each visitor\'s own address with the filter afoideli_enquiry_client_address, from the header the proxy alone sets (see the theme\'s readme.txt).', 'afoideli' ); ?></p>
</div>
	<?php
}
add_action( 'admin_notices', 'afoideli_enquiry_proxy_notice' );
