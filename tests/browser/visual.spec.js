import { test, expect } from '@playwright/test';

test.describe('Page de calibration', () => {
  test('affiche la liste des modules et la scène de calibration', async ({ page }) => {
    await page.goto('/calibrate.html');

    await expect(page.locator('h1')).toContainText('Calibration');
    await expect(page.locator('#module-select')).toBeVisible();
    await expect(page.locator('#calibrate-stage .calibrate-photo')).toBeVisible();
    await expect(page.locator('#calibrate-list .calibrate-item').first()).toBeVisible();
  });

  test('charge le module BRAINS par défaut avec ses overlays', async ({ page }) => {
    await page.goto('/calibrate.html');

    await expect(page.locator('#module-select')).toHaveValue('brains');
    const overlays = page.locator('.calibrate-overlay');
    await expect(overlays.first()).toBeVisible();
    // BRAINS a 9 contrôles + 8 entrées + 2 sorties = 19 overlays
    await expect(overlays).toHaveCount(19);
  });

  test('permet de changer de module', async ({ page }) => {
    await page.goto('/calibrate.html');

    await page.selectOption('#module-select', 'skies');
    await expect(page.locator('.calibrate-photo img')).toHaveAttribute('src', /skies/);
    // SKIES a 10 contrôles + 10 entrées + 2 sorties = 22 overlays
    await expect(page.locator('.calibrate-overlay')).toHaveCount(22);
  });

  test('le glisser-déposer déplace un overlay et met à jour les coordonnées', async ({ page }, testInfo) => {
    // Le glisser-déposer souris n'est testé que sur desktop : l'émulation
    // tactile headless ne déclenche pas les pointer events de manière fiable.
    // Sur mobile, le test clavier ci-dessous couvre la mise à jour des positions.
    if (testInfo.project.name === 'mobile') test.skip();

    await page.goto('/calibrate.html');

    const overlay = page.locator('.calibrate-overlay[data-kind="controls"][data-id="freq"]');
    await expect(overlay).toBeVisible();

    const listItem = page.locator('.calibrate-item[data-kind="controls"][data-id="freq"]');
    const initialText = await listItem.textContent();
    const initialMatch = initialText.match(/\[([\d.]+), ([\d.]+)\]/);
    const initialX = parseFloat(initialMatch[1]);
    const initialY = parseFloat(initialMatch[2]);

    const box = await overlay.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2 + 40, { steps: 5 });
    await page.mouse.up();

    const newText = await listItem.textContent();
    const newMatch = newText.match(/\[([\d.]+), ([\d.]+)\]/);
    const newX = parseFloat(newMatch[1]);
    const newY = parseFloat(newMatch[2]);

    expect(newX).toBeGreaterThan(initialX);
    expect(newY).toBeGreaterThan(initialY);
  });

  test('les flèches du clavier ajustent la position de l\'élément sélectionné', async ({ page }) => {
    await page.goto('/calibrate.html');

    const listItem = page.locator('.calibrate-item[data-kind="controls"][data-id="freq"]');
    await listItem.click();

    const initialText = await listItem.textContent();
    const initialMatch = initialText.match(/\[([\d.]+), ([\d.]+)\]/);
    const initialX = parseFloat(initialMatch[1]);

    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');

    const newText = await listItem.textContent();
    const newMatch = newText.match(/\[([\d.]+), ([\d.]+)\]/);
    const newX = parseFloat(newMatch[1]);

    expect(newX).toBe(initialX + 1); // 2 × 0.5
  });

  test('Maj+flèches ajuste par pas de 5', async ({ page }) => {
    await page.goto('/calibrate.html');

    const listItem = page.locator('.calibrate-item[data-kind="inputs"][data-id="voct"]');
    await listItem.click();

    const initialText = await listItem.textContent();
    const initialMatch = initialText.match(/\[([\d.]+), ([\d.]+)\]/);
    const initialY = parseFloat(initialMatch[2]);

    await page.keyboard.press('Shift+ArrowDown');

    const newText = await listItem.textContent();
    const newMatch = newText.match(/\[([\d.]+), ([\d.]+)\]/);
    const newY = parseFloat(newMatch[2]);

    expect(newY).toBe(initialY + 5);
  });

  test('le bouton Réinitialiser restaure les positions initiales', async ({ page }) => {
    await page.goto('/calibrate.html');

    const listItem = page.locator('.calibrate-item[data-kind="controls"][data-id="freq"]');
    const initialText = await listItem.textContent();

    // Déplacer l'élément
    await listItem.click();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    const movedText = await listItem.textContent();
    expect(movedText).not.toBe(initialText);

    // Réinitialiser
    await page.click('#reset-button');
    const resetText = await page.locator('.calibrate-item[data-kind="controls"][data-id="freq"]').textContent();
    expect(resetText).toBe(initialText);
  });

  test('l\'export génère le bloc photo-layout.js', async ({ page }) => {
    await page.goto('/calibrate.html');

    await page.click('#export-button');

    await expect(page.locator('#calibrate-export')).toBeVisible();
    const exportText = await page.locator('#calibrate-export-text').inputValue();

    expect(exportText).toContain('brains: {');
    expect(exportText).toContain('ratio:');
    expect(exportText).toContain('defaults:');
    expect(exportText).toContain('controls: {');
    expect(exportText).toContain('inputs: {');
    expect(exportText).toContain('outputs: {');
    expect(exportText).toContain('freq:');
    expect(exportText).toContain('voct:');
    expect(exportText).toContain('out1:');
  });

  test('capture de la page de calibration', async ({ page }, testInfo) => {
    await page.goto('/calibrate.html');
    await page.waitForLoadState('networkidle');
    await expect(page.locator('.calibrate-photo img')).toBeVisible();
    await page.screenshot({
      path: 'tests/browser/snapshots/calibrate-' + testInfo.project.name + '.png',
      fullPage: true,
    });
  });

  test('capture de la page de calibration avec export visible', async ({ page }, testInfo) => {
    await page.goto('/calibrate.html');
    await page.waitForLoadState('networkidle');
    await page.click('#export-button');
    await expect(page.locator('#calibrate-export')).toBeVisible();
    await page.screenshot({
      path: 'tests/browser/snapshots/calibrate-export-' + testInfo.project.name + '.png',
      fullPage: true,
    });
  });
});

test.describe('Rendu du rack (new.html)', () => {
  test('capture du rack avec les modules', async ({ page }, testInfo) => {
    await page.goto('/new.html');
    await page.waitForLoadState('networkidle');
    await expect(page.locator('.rack-row').first()).toBeVisible();
    await expect(page.locator('.module').first()).toBeVisible();
    await page.screenshot({
      path: 'tests/browser/snapshots/rack-' + testInfo.project.name + '.png',
      fullPage: true,
    });
  });

  test('les overlays sont positionnés sur les photos des modules', async ({ page }) => {
    await page.goto('/new.html');
    await page.waitForLoadState('networkidle');

    const firstModule = page.locator('.module').first();
    await expect(firstModule.locator('.module-photo')).toBeVisible();
    await expect(firstModule.locator('.control').first()).toBeVisible();
    await expect(firstModule.locator('.jack').first()).toBeVisible();
  });
});

test.describe('Page d\'accueil', () => {
  test('capture de la liste des patches', async ({ page }, testInfo) => {
    await page.goto('/index.html');
    await page.waitForLoadState('networkidle');
    await page.screenshot({
      path: 'tests/browser/snapshots/home-' + testInfo.project.name + '.png',
      fullPage: true,
    });
  });
});
