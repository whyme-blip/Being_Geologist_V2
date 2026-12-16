// =========================================================
// VECTOR-DIGITIZER.JS - GEOLOGICAL POLYLINE & POLYGON ENGINE
// Supports Drawing Over GeoPDF/GeoTIFF, Attributes & KML/KMZ/SHP Export
// =========================================================

let drawnItemsGroup = null;
let drawControlInstance = null;

// Load saved GeoJSON features per project
function getProjectDrawnStorageKey() {
  return `drawnShapes_${typeof activeProjectId !== 'undefined' ? activeProjectId : 'PROJ-001'}`;
}

function initVectorDigitizer() {
  if (!mapInstance || typeof L.Control.Draw === 'undefined') return;

  // Create dedicated high-priority pane so shapes always stay visible above GeoPDF/GeoTIFF rasters
  if (!mapInstance.getPane('digitizerPane')) {
    const pane = mapInstance.createPane('digitizerPane');
    pane.style.zIndex = 650;
  }

  if (!drawnItemsGroup) {
    drawnItemsGroup = new L.FeatureGroup([], { pane: 'digitizerPane' }).addTo(mapInstance);
  }

  // Add Leaflet.draw toolbar once
  if (!drawControlInstance) {
    drawControlInstance = new L.Control.Draw({
      position: 'topleft',
      draw: {
        polyline: {
          shapeOptions: { color: '#d35400', weight: 3.5, opacity: 0.95 }
        },
        polygon: {
          allowIntersection: false,
          showArea: true,
          shapeOptions: { color: '#8e44ad', fillColor: '#9b59b6', fillOpacity: 0.3, weight: 2.5 }
        },
        rectangle: {
          shapeOptions: { color: '#2980b9', fillColor: '#3498db', fillOpacity: 0.25, weight: 2.5 }
        },
        circle: false,
        circlemarker: false,
        marker: false
      },
      edit: {
        featureGroup: drawnItemsGroup,
        remove: true
      }
    });
    mapInstance.addControl(drawControlInstance);

    // Handle newly created shapes
    mapInstance.on(L.Draw.Event.CREATED, function (e) {
      const layer = e.layer;
      const shapeType = e.layerType === 'polyline' ? 'Line / Contact' : 'Polygon / Unit';

      const name = prompt(`Enter ${shapeType} Name (e.g., Jutogh Thrust, Khirki Quartzite):`, '') || `Unnamed_${Date.now().toString().slice(-4)}`;
      const unitOrType = prompt('Enter Lithology / Structure Category:', '') || shapeType;
      const remarks = prompt('Enter Geological Remarks / Observations:', '') || '';

      layer.feature = {
        type: 'Feature',
        properties: {
          id: Date.now(),
          project: typeof activeProjectId !== 'undefined' ? activeProjectId : 'PROJ-001',
          name: name.trim(),
          category: unitOrType.trim(),
          remarks: remarks.trim(),
          geomType: e.layerType,
          createdAt: new Date().toISOString()
        }
      };

      bindShapePopup(layer);
      drawnItemsGroup.addLayer(layer);
      saveDrawnShapes();
    });

    // Handle vertex edits or deletions via toolbar
    mapInstance.on(L.Draw.Event.EDITED, saveDrawnShapes);
    mapInstance.on(L.Draw.Event.DELETED, saveDrawnShapes);
  }

  loadSavedDrawnShapes();
}

function bindShapePopup(layer) {
  const p = layer.feature?.properties || {};
  const html = `
    <div style="font-family: sans-serif; font-size: 12px; min-width: 190px;">
      <div style="font-weight: bold; font-size: 13px; color: #1f3a5f; border-bottom: 1px solid #ddd; padding-bottom: 3px; margin-bottom: 4px;">
        ✏️ ${escapeHTML(p.name || 'Shape')}
      </div>
      <div><b>Category:</b> ${escapeHTML(p.category || '-')}</div>
      ${p.remarks ? `<div style="margin-top: 3px; color: #444;"><b>Remarks:</b> ${escapeHTML(p.remarks)}</div>` : ''}
      <button type="button" onclick="editDrawnShapeAttributes(${p.id})" class="btn-ok" style="width: 100%; margin-top: 8px; padding: 4px 8px; font-size: 11px;">
        📝 Edit Attributes
      </button>
    </div>
  `;
  layer.bindPopup(html);
}

function editDrawnShapeAttributes(featureId) {
  if (!drawnItemsGroup) return;
  drawnItemsGroup.eachLayer(layer => {
    if (layer.feature && layer.feature.properties && layer.feature.properties.id === featureId) {
      const p = layer.feature.properties;
      const newName = prompt('Edit Name:', p.name);
      if (newName !== null) p.name = newName.trim();

      const newCat = prompt('Edit Category / Lithology:', p.category);
      if (newCat !== null) p.category = newCat.trim();

      const newRem = prompt('Edit Remarks:', p.remarks);
      if (newRem !== null) p.remarks = newRem.trim();

      bindShapePopup(layer);
      layer.openPopup();
      saveDrawnShapes();
    }
  });
}

function saveDrawnShapes() {
  if (!drawnItemsGroup) return;
  const geojson = drawnItemsGroup.toGeoJSON();
  localStorage.setItem(getProjectDrawnStorageKey(), JSON.stringify(geojson));
  updateDrawnShapesCounter();
}

function loadSavedDrawnShapes() {
  if (!drawnItemsGroup) return;
  drawnItemsGroup.clearLayers();

  const raw = localStorage.getItem(getProjectDrawnStorageKey());
  if (!raw) {
    updateDrawnShapesCounter();
    return;
  }

  try {
    const geojson = JSON.parse(raw);
    L.geoJSON(geojson, {
      pane: 'digitizerPane',
      style: feature => {
        const isLine = feature.geometry.type === 'LineString' || feature.geometry.type === 'MultiLineString';
        return isLine
          ? { color: '#d35400', weight: 3.5, opacity: 0.95 }
          : { color: '#8e44ad', fillColor: '#9b59b6', fillOpacity: 0.3, weight: 2.5 };
      },
      onEachFeature: (feature, layer) => {
        layer.feature = feature;
        bindShapePopup(layer);
        drawnItemsGroup.addLayer(layer);
      }
    });
  } catch (e) {
    console.warn('Error loading saved shapes:', e);
  }

  updateDrawnShapesCounter();
}

function updateDrawnShapesCounter() {
  const el = document.getElementById('drawnShapesCount');
  if (!el || !drawnItemsGroup) return;
  let count = 0;
  drawnItemsGroup.eachLayer(() => count++);
  el.textContent = count;
}

function clearAllDrawnShapes() {
  if (!drawnItemsGroup) return;
  if (confirm('Delete all digitized polylines and polygons for this project?')) {
    drawnItemsGroup.clearLayers();
    saveDrawnShapes();
  }
}

// =========================================================
// GIS EXPORTERS: KML, KMZ & ZIPPED ESRI SHAPEFILE (WGS84)
// =========================================================
function buildDrawnKMLString() {
  const geojson = drawnItemsGroup ? drawnItemsGroup.toGeoJSON() : { features: [] };
  if (!geojson.features || geojson.features.length === 0) return null;

  const projName = typeof activeProjectId !== 'undefined' ? activeProjectId : 'PROJ-001';
  let kml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>${escapeHTML(projName)}_Digitized_Geology</name>
    <Style id="geoLineStyle">
      <LineStyle><color>ff0054d3</color><width>3.5</width></LineStyle>
    </Style>
    <Style id="geoPolyStyle">
      <LineStyle><color>ffad448e</color><width>2.5</width></LineStyle>
      <PolyStyle><color>4db6599b</color></PolyStyle>
    </Style>`;

  geojson.features.forEach((f, idx) => {
    const p = f.properties || {};
    const name = escapeHTML(p.name || `Feature_${idx + 1}`);
    const desc = escapeHTML(`Category: ${p.category || '-'}\nRemarks: ${p.remarks || '-'}`);
    const geom = f.geometry;

    if (geom.type === 'LineString') {
      const coords = geom.coordinates.map(c => `${c[0]},${c[1]},0`).join(' ');
      kml += `
    <Placemark>
      <name>${name}</name>
      <description>${desc}</description>
      <styleUrl>#geoLineStyle</styleUrl>
      <ExtendedData>
        <Data name="Category"><value>${escapeHTML(p.category || '')}</value></Data>
        <Data name="Remarks"><value>${escapeHTML(p.remarks || '')}</value></Data>
      </ExtendedData>
      <LineString><tessellate>1</tessellate><coordinates>${coords}</coordinates></LineString>
    </Placemark>`;
    } else if (geom.type === 'Polygon') {
      const ring = geom.coordinates[0].map(c => `${c[0]},${c[1]},0`).join(' ');
      kml += `
    <Placemark>
      <name>${name}</name>
      <description>${desc}</description>
      <styleUrl>#geoPolyStyle</styleUrl>
      <ExtendedData>
        <Data name="Category"><value>${escapeHTML(p.category || '')}</value></Data>
        <Data name="Remarks"><value>${escapeHTML(p.remarks || '')}</value></Data>
      </ExtendedData>
      <Polygon><outerBoundaryIs><LinearRing><coordinates>${ring}</coordinates></LinearRing></outerBoundaryIs></Polygon>
    </Placemark>`;
    }
  });

  kml += `\n  </Document>\n</kml>`;
  return kml;
}

function exportDrawnKML() {
  const kml = buildDrawnKMLString();
  if (!kml) { alert('No digitized polylines or polygons to export.'); return; }
  const projName = typeof activeProjectId !== 'undefined' ? activeProjectId : 'PROJ-001';
  download(`${projName}_Shapes.kml`, kml, 'application/vnd.google-earth.kml+xml');
}

async function exportDrawnKMZ() {
  const kml = buildDrawnKMLString();
  if (!kml) { alert('No digitized polylines or polygons to export.'); return; }
  if (typeof JSZip === 'undefined') { alert('JSZip library not loaded.'); return; }

  const projName = typeof activeProjectId !== 'undefined' ? activeProjectId : 'PROJ-001';
  const zip = new JSZip();
  zip.file('doc.kml', kml);

  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${projName}_Shapes.kmz`;
  a.click();
}

function exportDrawnShapefile() {
  const geojson = drawnItemsGroup ? drawnItemsGroup.toGeoJSON() : { features: [] };
  if (!geojson.features || geojson.features.length === 0) {
    alert('No digitized polylines or polygons to export.');
    return;
  }
  if (typeof shpwrite === 'undefined') {
    alert('Shapefile export library (shp-write) not loaded.');
    return;
  }

  // Sanitize property keys to <=10 chars for ESRI DBF compatibility
  const cleanGeoJson = {
    type: 'FeatureCollection',
    features: geojson.features.map((f, idx) => {
      const p = f.properties || {};
      return {
        type: 'Feature',
        geometry: f.geometry,
        properties: {
          ID: idx + 1,
          NAME: String(p.name || '').slice(0, 50),
          CATEGORY: String(p.category || '').slice(0, 50),
          REMARKS: String(p.remarks || '').slice(0, 100),
          PROJECT: String(p.project || '').slice(0, 30)
        }
      };
    })
  };

  const projName = typeof activeProjectId !== 'undefined' ? activeProjectId : 'PROJ-001';
  shpwrite.download(cleanGeoJson, {
    folder: `${projName}_Shapefiles`,
    types: {
      polyline: `${projName}_Lines`,
      polygon: `${projName}_Polygons`
    }
  });
}
