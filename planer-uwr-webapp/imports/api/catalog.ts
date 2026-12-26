import { Meteor } from 'meteor/meteor';
import { Mongo } from 'meteor/mongo';
import { CatalogProvider } from '../domain/catalog';
import type { CatalogRecord } from '../domain/catalog/view';

type Revision = {
  provider: CatalogProvider;
  revision: string;
  completeness: 'complete' | 'unknown';
};
type RecordRow = {
  provider: CatalogProvider;
  revision: string;
  record: CatalogRecord;
};

// Only a server setting can select the test collections. No subscription accepts a target argument.
export const testCatalog = Meteor.settings.public?.catalogMode === 'test';
const target = testCatalog ? 'test' : 'active';
export const catalogSubscription = 'catalog.' + target;
const heads = 'catalog_' + target + '_heads';
export const CatalogRevisions = new Mongo.Collection<Revision>(heads);
export const CatalogRecords = new Mongo.Collection<RecordRow>('catalog_' + target + '_records');

if (Meteor.isServer) {
  Meteor.publish(catalogSubscription, function () {
    const selector: Mongo.Selector<Revision> = testCatalog ? { completeness: { $in: ['unknown', 'complete'] } } : { completeness: 'complete' };
    const revisions = CatalogRevisions.find(selector).fetch();
    if (!revisions.length) {
      this.ready();
      return;
    }
    const versions = revisions.map(({ provider, revision }) => ({ provider, revision } as const));
    for (const { provider, revision, completeness } of revisions) {
      this.added(heads, revision, { provider, revision, completeness });
    }
    return CatalogRecords.find({ $or: versions });
  });
}
