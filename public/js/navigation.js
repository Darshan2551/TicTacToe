(function attachNavigation(globalObj) {
  function ensurePageTransitionLayer() {
    let layer = document.querySelector('#page-transition-layer');
    if (layer) return layer;

    layer = document.createElement('div');
    layer.id = 'page-transition-layer';
    layer.className = 'page-transition-layer';
    layer.innerHTML = '<div class="loader-ring"></div><span>Loading Arena...</span>';
    document.body.appendChild(layer);
    return layer;
  }

  function navigate(url) {
    const layer = ensurePageTransitionLayer();
    layer.classList.add('active');
    setTimeout(() => {
      globalObj.location.href = url;
    }, 180);
  }

  function wireNavTriggers() {
    document.querySelectorAll('[data-nav]').forEach((node) => {
      node.addEventListener('click', (event) => {
        const target = node.getAttribute('data-nav');
        if (!target) return;
        event.preventDefault();
        navigate(target);
      });
    });
  }

  function onReady() {
    document.body.classList.add('page-ready');
    wireNavTriggers();

    const layer = ensurePageTransitionLayer();
    layer.classList.remove('active');

    window.addEventListener('pageshow', () => {
      layer.classList.remove('active');
      document.body.classList.add('page-ready');
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', onReady, { once: true });
  } else {
    onReady();
  }

  globalObj.TTTNavigation = {
    navigate,
  };
})(window);
