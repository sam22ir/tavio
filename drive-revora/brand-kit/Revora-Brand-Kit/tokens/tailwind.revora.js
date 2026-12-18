// Revora — à fusionner dans tailwind.config.js (nécessite revora-tokens.css)
module.exports = {
  "theme": {
    "extend": {
      "colors": {
        "revora": {
          "royal": "var(--rv-royal)",
          "royal-deep": "var(--rv-royal-deep)",
          "royal-soft": "var(--rv-royal-soft)",
          "royal-white": "var(--rv-royal-white)",
          "royal-bright": "var(--rv-royal-bright)",
          "royal-200": "var(--rv-royal-200)",
          "on-royal": "var(--rv-on-royal)",
          "ink": "var(--rv-ink)",
          "ink-muted": "var(--rv-ink-muted)",
          "surface": "var(--rv-surface)",
          "surface-alt": "var(--rv-surface-alt)",
          "line": "var(--rv-line)",
          "success": "var(--rv-success)",
          "danger": "var(--rv-danger)"
        }
      },
      "fontFamily": {
        "revora": [
          "GE SS Two",
          "Montserrat",
          "Segoe UI",
          "Tahoma",
          "sans-serif"
        ]
      },
      "spacing": {
        "rv-1": "4px",
        "rv-2": "8px",
        "rv-3": "12px",
        "rv-4": "16px",
        "rv-6": "24px",
        "rv-8": "32px",
        "rv-12": "48px",
        "rv-16": "64px"
      },
      "borderRadius": {
        "rv-none": "0px",
        "rv-sm": "4px",
        "rv-md": "8px",
        "rv-lg": "16px",
        "rv-pill": "999px"
      },
      "boxShadow": {
        "rv-card": "var(--rv-shadow-card)"
      }
    }
  }
};
