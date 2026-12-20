// Poses de máximo acercamiento de cada pareja pulgar–dedo (grados de la guía 3D), generadas por
// tools/resolver-pinzas.mjs: almohadillas enfrentadas a ~0,6 mm, sin atravesar dedos ni palma.
// No se editan a mano: si cambia la mano (hand.js), se vuelve a correr el resolvedor.
export const PINCH_TARGETS = {
  "indice": {
    "finger": {
      "mcp": 53.28,
      "pip": 50.11,
      "dip": 22.55,
      "abd": -16
    },
    "thumb": {
      "cmcFlex": 58.82,
      "cmcAbd": -0.37,
      "cmcRot": -104.46,
      "mcp": 4,
      "ip": 4
    },
    "cup": {},
    "synergy": {
      "total": 125.94,
      "share": 0.42,
      "abd": -16
    }
  },
  "medio": {
    "finger": {
      "mcp": 44.82,
      "pip": 72.13,
      "dip": 32.46,
      "abd": 16
    },
    "thumb": {
      "cmcFlex": 45.1,
      "cmcAbd": -23.94,
      "cmcRot": 128.84,
      "mcp": 4,
      "ip": 4
    },
    "cup": {},
    "synergy": {
      "total": 149.4,
      "share": 0.3,
      "abd": 16
    }
  },
  "anular": {
    "finger": {
      "mcp": 43.68,
      "pip": 70.3,
      "dip": 31.63,
      "abd": 16
    },
    "thumb": {
      "cmcFlex": 59.08,
      "cmcAbd": -30.57,
      "cmcRot": 142.5,
      "mcp": 4,
      "ip": 4
    },
    "cup": {
      "anular": 0
    },
    "synergy": {
      "total": 145.61,
      "share": 0.3,
      "abd": 16
    }
  },
  "menique": {
    "finger": {
      "mcp": 50.91,
      "pip": 42.87,
      "dip": 19.29,
      "abd": 16
    },
    "thumb": {
      "cmcFlex": 80.24,
      "cmcAbd": -15.8,
      "cmcRot": -124.81,
      "mcp": 5.85,
      "ip": 4
    },
    "cup": {
      "menique": 0,
      "anular": 0.03
    },
    "synergy": {
      "total": 113.08,
      "share": 0.45,
      "abd": 16
    }
  }
}
