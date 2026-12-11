<?php
/**
 * Test harness only: the mailer of tools/wp/mu-mail.php. WordPress's WP_PHPMailer, whose last step writes the message
 * to a file instead of sending it.
 *
 * @package afoideli
 */

/**
 * WP_PHPMailer that writes what it would send.
 */
class Afd_Test_Mailer extends WP_PHPMailer {

	/**
	 * Writes the message as PHPMailer built it (getSentMIMEMessage: every header, To and Subject included, then the
	 * body as encoded), or refuses it while AFD_MAIL_DIR/fail exists.
	 *
	 * @return bool
	 * @throws PHPMailer\PHPMailer\Exception When refusing.
	 */
	public function postSend() {
		if ( is_file( AFD_MAIL_DIR . '/fail' ) ) {
			throw new PHPMailer\PHPMailer\Exception( 'The test mail catcher refused the message.' );
		}
		if ( ! is_dir( AFD_MAIL_DIR ) ) {
			mkdir( AFD_MAIL_DIR, 0700, true );
		}
		file_put_contents( AFD_MAIL_DIR . '/' . sprintf( '%.6f', microtime( true ) ) . '-' . getmypid() . '.eml', $this->getSentMIMEMessage() );
		return true;
	}
}
