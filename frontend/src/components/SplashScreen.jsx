/**
 * La misma pantalla de carga de index.html (estilos inline allí), para cuando
 * la app vuelve a esperar al servidor: reintentos o un servidor que despierta.
 */

const asset = (file) => `${import.meta.env.BASE_URL}brand/${file}`;

function SplashScreen({ message = 'Preparando tu espacio…', hint }) {
  return (
    <div className="kefai-splash" role="status" aria-live="polite">
      <div className="kefai-splash-stage" aria-hidden="true">
        <span className="kefai-splash-trail"><i /><i /><i /></span>
        <span className="kefai-splash-runner"><img src={asset('kefai-mark.svg')} alt="" width="100" height="77" /></span>
        <span className="kefai-splash-track" />
      </div>
      <img className="kefai-splash-word" src={asset('kefai-wordmark.svg')} alt="KEFAI" width="124" height="56" />
      <p className="kefai-splash-msg">{message}</p>
      {hint ? <p className="kefai-splash-hint">{hint}</p> : null}
    </div>
  );
}

export default SplashScreen;
