// ============================================================================
// FONT CATALOG
// Web fonts bundled in /fonts (latin subset, from Google Fonts). The content
// script uses this to load the chosen family on the portal with
// chrome.runtime.getURL, so it works offline and under the portal's CSP.
// System fonts (Arial, Georgia, Consolas, ...) are not listed: they come
// from the user's computer.
// ============================================================================

const PE_FONT_FACES = {
  "Roboto": [
    {
      "weight": "400 700",
      "file": "fonts/roboto-400.woff2"
    }
  ],
  "Inter": [
    {
      "weight": "400 700",
      "file": "fonts/inter-400.woff2"
    }
  ],
  "Open Sans": [
    {
      "weight": "400 700",
      "file": "fonts/open-sans-400.woff2"
    }
  ],
  "Montserrat": [
    {
      "weight": "400 700",
      "file": "fonts/montserrat-400.woff2"
    }
  ],
  "Poppins": [
    {
      "weight": "400",
      "file": "fonts/poppins-400.woff2"
    },
    {
      "weight": "700",
      "file": "fonts/poppins-700.woff2"
    }
  ],
  "Raleway": [
    {
      "weight": "400 700",
      "file": "fonts/raleway-400.woff2"
    }
  ],
  "Lato": [
    {
      "weight": "400",
      "file": "fonts/lato-400.woff2"
    },
    {
      "weight": "700",
      "file": "fonts/lato-700.woff2"
    }
  ],
  "Nunito": [
    {
      "weight": "400 700",
      "file": "fonts/nunito-400.woff2"
    }
  ],
  "Nunito Sans": [
    {
      "weight": "400 700",
      "file": "fonts/nunito-sans-400.woff2"
    }
  ],
  "Work Sans": [
    {
      "weight": "400 700",
      "file": "fonts/work-sans-400.woff2"
    }
  ],
  "DM Sans": [
    {
      "weight": "400 700",
      "file": "fonts/dm-sans-400.woff2"
    }
  ],
  "Manrope": [
    {
      "weight": "400 700",
      "file": "fonts/manrope-400.woff2"
    }
  ],
  "Source Sans 3": [
    {
      "weight": "400 700",
      "file": "fonts/source-sans-3-400.woff2"
    }
  ],
  "Ubuntu": [
    {
      "weight": "400",
      "file": "fonts/ubuntu-400.woff2"
    },
    {
      "weight": "700",
      "file": "fonts/ubuntu-700.woff2"
    }
  ],
  "Noto Sans": [
    {
      "weight": "400 700",
      "file": "fonts/noto-sans-400.woff2"
    }
  ],
  "Fira Sans": [
    {
      "weight": "400",
      "file": "fonts/fira-sans-400.woff2"
    },
    {
      "weight": "700",
      "file": "fonts/fira-sans-700.woff2"
    }
  ],
  "Rubik": [
    {
      "weight": "400 700",
      "file": "fonts/rubik-400.woff2"
    }
  ],
  "Quicksand": [
    {
      "weight": "400 700",
      "file": "fonts/quicksand-400.woff2"
    }
  ],
  "Josefin Sans": [
    {
      "weight": "400 700",
      "file": "fonts/josefin-sans-400.woff2"
    }
  ],
  "Mulish": [
    {
      "weight": "400 700",
      "file": "fonts/mulish-400.woff2"
    }
  ],
  "Karla": [
    {
      "weight": "400 700",
      "file": "fonts/karla-400.woff2"
    }
  ],
  "PT Sans": [
    {
      "weight": "400",
      "file": "fonts/pt-sans-400.woff2"
    },
    {
      "weight": "700",
      "file": "fonts/pt-sans-700.woff2"
    }
  ],
  "IBM Plex Sans": [
    {
      "weight": "400 700",
      "file": "fonts/ibm-plex-sans-400.woff2"
    }
  ],
  "Merriweather": [
    {
      "weight": "400 700",
      "file": "fonts/merriweather-400.woff2"
    }
  ],
  "Playfair Display": [
    {
      "weight": "400 700",
      "file": "fonts/playfair-display-400.woff2"
    }
  ],
  "Libre Baskerville": [
    {
      "weight": "400 700",
      "file": "fonts/libre-baskerville-400.woff2"
    }
  ],
  "Cormorant Garamond": [
    {
      "weight": "400 700",
      "file": "fonts/cormorant-garamond-400.woff2"
    }
  ],
  "Roboto Slab": [
    {
      "weight": "400 700",
      "file": "fonts/roboto-slab-400.woff2"
    }
  ],
  "PT Serif": [
    {
      "weight": "400",
      "file": "fonts/pt-serif-400.woff2"
    },
    {
      "weight": "700",
      "file": "fonts/pt-serif-700.woff2"
    }
  ],
  "Zilla Slab": [
    {
      "weight": "400",
      "file": "fonts/zilla-slab-400.woff2"
    },
    {
      "weight": "700",
      "file": "fonts/zilla-slab-700.woff2"
    }
  ],
  "Lora": [
    {
      "weight": "400 700",
      "file": "fonts/lora-400.woff2"
    }
  ],
  "Roboto Mono": [
    {
      "weight": "400 700",
      "file": "fonts/roboto-mono-400.woff2"
    }
  ],
  "Source Code Pro": [
    {
      "weight": "400 700",
      "file": "fonts/source-code-pro-400.woff2"
    }
  ],
  "Fira Code": [
    {
      "weight": "400 700",
      "file": "fonts/fira-code-400.woff2"
    }
  ],
  "JetBrains Mono": [
    {
      "weight": "400 700",
      "file": "fonts/jetbrains-mono-400.woff2"
    }
  ],
  "IBM Plex Mono": [
    {
      "weight": "400",
      "file": "fonts/ibm-plex-mono-400.woff2"
    },
    {
      "weight": "700",
      "file": "fonts/ibm-plex-mono-700.woff2"
    }
  ],
  "Space Mono": [
    {
      "weight": "400",
      "file": "fonts/space-mono-400.woff2"
    },
    {
      "weight": "700",
      "file": "fonts/space-mono-700.woff2"
    }
  ],
  "Oswald": [
    {
      "weight": "400 700",
      "file": "fonts/oswald-400.woff2"
    }
  ],
  "Bebas Neue": [
    {
      "weight": "400",
      "file": "fonts/bebas-neue-400.woff2"
    }
  ],
  "Anton": [
    {
      "weight": "400",
      "file": "fonts/anton-400.woff2"
    }
  ],
  "Barlow Condensed": [
    {
      "weight": "400",
      "file": "fonts/barlow-condensed-400.woff2"
    },
    {
      "weight": "700",
      "file": "fonts/barlow-condensed-700.woff2"
    }
  ],
  "Roboto Condensed": [
    {
      "weight": "400 700",
      "file": "fonts/roboto-condensed-400.woff2"
    }
  ],
  "Archivo Narrow": [
    {
      "weight": "400 700",
      "file": "fonts/archivo-narrow-400.woff2"
    }
  ],
  "Pacifico": [
    {
      "weight": "400",
      "file": "fonts/pacifico-400.woff2"
    }
  ],
  "Dancing Script": [
    {
      "weight": "400 700",
      "file": "fonts/dancing-script-400.woff2"
    }
  ],
  "Caveat": [
    {
      "weight": "400 700",
      "file": "fonts/caveat-400.woff2"
    }
  ],
  "Lobster": [
    {
      "weight": "400",
      "file": "fonts/lobster-400.woff2"
    }
  ],
  "Satisfy": [
    {
      "weight": "400",
      "file": "fonts/satisfy-400.woff2"
    }
  ],
  "Great Vibes": [
    {
      "weight": "400",
      "file": "fonts/great-vibes-400.woff2"
    }
  ],
  "Shadows Into Light": [
    {
      "weight": "400",
      "file": "fonts/shadows-into-light-400.woff2"
    }
  ]
};
