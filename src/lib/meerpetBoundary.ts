import type { FocusBoundaryGeoJson } from './geocoding';

/**
 * Trimmed Meerpet–Jillelaguda Municipal Corporation border polygon (PIN 500097).
 * Format: GeoJSON [longitude, latitude] ring order.
 *
 * Strictly stays:
 * - SOUTH of Inner Ring Road (~17.3376–17.3413), Champapet (17.3446), and Bairamalguda (17.3422).
 * - EAST of Kanchan Bagh (78.5099), Hafiz Baba Nagar (78.4911), Uppuguda (78.4842), and Barkas (78.4765).
 * - WEST of Vanasthalipuram (78.5683) and Chintalkunta (78.5637).
 * - NORTH of Almasguda (17.3083).
 *
 * Includes core Meerpet–Jillelaguda landmarks:
 * - Meerpet center / Main Road (17.32267, 78.53093)
 * - Pragathi Colony / TRR College of Technology (17.32182, 78.52812)
 * - Medibowli / Teegala Krishna Reddy Engineering College (17.32345, 78.53621)
 * - TKR College Road (17.32974, 78.53735)
 * - SRR Colony, TSR Nagar (17.31840, 78.52822), Talla Cheruvu (17.31577, 78.52810)
 * - Meerpet Police Station line (southern side) & Jillelaguda (17.33161, 78.52471)
 */
export const MEERPET_BOUNDARY_GEOJSON: FocusBoundaryGeoJson = {
  type: 'Polygon',
  coordinates: [
    [
      // South-east corner (east of TKR/Medibowli, well west of Vanasthalipuram & Chintalkunta)
      [78.5404, 17.3158],
      [78.5398, 17.3204],
      [78.5394, 17.3248],
      [78.5389, 17.3282],
      [78.5386, 17.3316],
      [78.5368, 17.3346],
      [78.5356, 17.3358],

      // Northern edge (strictly south of Inner Ring Road, Champapet & Bairamalguda)
      [78.533, 17.3356],
      [78.5294, 17.3361],
      [78.5254, 17.3363],
      [78.5218, 17.3361],
      [78.5186, 17.3344],

      // Western edge (strictly east of Kanchan Bagh, Hafiz Baba Nagar, Uppuguda & Barkas)
      [78.5166, 17.3304],
      [78.5164, 17.3264],
      [78.5174, 17.3224],
      [78.5188, 17.3182],
      [78.5198, 17.3144],

      // Southern edge (keeps Meerpet Police Station line, TSR Nagar & Talla Cheruvu inside; Almasguda outside)
      [78.5244, 17.3128],
      [78.5292, 17.3129],
      [78.534, 17.3133],
      [78.5382, 17.314],

      // Close ring
      [78.5404, 17.3158],
    ],
  ],
};

/** Padded [southWest, northEast] bounds matching the trimmed Meerpet polygon. */
export const MEERPET_MAX_BOUNDS: [[number, number], [number, number]] = [
  [17.308, 78.511],
  [17.342, 78.548],
];
