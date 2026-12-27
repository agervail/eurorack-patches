import { test, expect } from '@playwright/test';

test.describe('Mode édition du rack', () => {
  test('la vue par défaut est épurée (rack-clean)', async ({ page }) => {
    await page.goto('/new.html');
    await page.waitForLoadState('networkidle');

    const rack = page.locator('#rack');
    await expect(rack).toHaveClass(/rack-clean/);

    // Pas de boutons d'édition visibles
    await expect(page.locator('.module-drag-handle').first()).not.toBeVisible();
    await expect(page.locator('.module-remove').first()).not.toBeVisible();
    await expect(page.locator('.module-layout-controls').first()).not.toBeVisible();

    // Pas de headers de modules
    await expect(page.locator('.module-header').first()).not.toBeVisible();

    // Pas de tags de ligne
    await expect(page.locator('.rack-row-tag').first()).not.toBeVisible();
  });

  test('le toggle active le mode édition et affiche les boutons', async ({ page }) => {
    await page.goto('/new.html');
    await page.waitForLoadState('networkidle');

    const toggle = page.locator('.rack-toolbar button');
    await expect(toggle).toContainText('Mode édition');

    await toggle.click();

    const rack = page.locator('#rack');
    await expect(rack).not.toHaveClass(/rack-clean/);

    // Les boutons d'édition sont visibles
    await expect(page.locator('.module-drag-handle').first()).toBeVisible();
    await expect(page.locator('.module-remove').first()).toBeVisible();
    await expect(page.locator('.module-layout-controls').first()).toBeVisible();

    // Les headers sont visibles
    await expect(page.locator('.module-header').first()).toBeVisible();

    // Les tags de ligne sont visibles
    await expect(page.locator('.rack-row-tag').first()).toBeVisible();

    // Le texte du toggle a changé
    await expect(toggle).toContainText('Vue rack');
  });

  test('le toggle désactive le mode édition et masque les boutons', async ({ page }) => {
    await page.goto('/new.html');
    await page.waitForLoadState('networkidle');

    const toggle = page.locator('.rack-toolbar button');

    // Activer le mode édition
    await toggle.click();
    await expect(page.locator('#rack')).not.toHaveClass(/rack-clean/);

    // Désactiver le mode édition
    await toggle.click();
    await expect(page.locator('#rack')).toHaveClass(/rack-clean/);
    await expect(page.locator('.module-drag-handle').first()).not.toBeVisible();
    await expect(toggle).toContainText('Mode édition');
  });

  test('patch.html est toujours en mode clean (readonly)', async ({ page }) => {
    await page.goto('/patch.html?id=20261224-145839-fe7b7c');
    await page.waitForLoadState('networkidle');

    const rack = page.locator('#rack');
    await expect(rack).toHaveClass(/rack-clean/);
    await expect(rack).toHaveClass(/rack-readonly/);

    // Pas de toolbar de toggle en readonly
    await expect(page.locator('.rack-toolbar')).not.toBeVisible();

    // Pas de boutons d'édition
    await expect(page.locator('.module-drag-handle').first()).not.toBeVisible();
  });
});
