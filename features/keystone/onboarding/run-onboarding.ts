import coreSeed from '../../platform/onboarding/lib/seed.json'
import expansionSeed from '../../platform/onboarding/lib/expansion-seed.json'
import { applySeedCovers } from './seed-covers'
import { applyCoreSeed, applyExpansionSeed, type SeedContext, type SeedTarget } from './seed-runtime'

export async function runRealEstateOnboarding(context: SeedContext, target: SeedTarget, template: 'full' | 'minimal' = 'full') {
  const core = await applyCoreSeed(context, coreSeed, target, template)
  // Setup is not evidence of licensure, signed engagement or permission to publish.
  const selectedProperties = new Set(coreSeed.sections.properties.items.filter(item => item.templates.includes(template)).map(item => item.data.slug))
  await applySeedCovers(context, coreSeed.imagePack.properties, selectedProperties, target)
  const expansion = template === 'full' ? await applyExpansionSeed(context, expansionSeed, target) : { created: 0, skipped: 0, total: 0 }
  return { core, expansion }
}
