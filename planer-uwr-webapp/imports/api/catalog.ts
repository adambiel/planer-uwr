import { Meteor } from 'meteor/meteor';
import { Mongo } from 'meteor/mongo';
import { CatalogProvider } from '../domain/catalog';
import type { PreparedCatalog } from '../../server/imports/prepare';

type ActiveRevision = {
  provider: CatalogProvider;
  revision: string;
  completeness: 'complete';
};
type ActiveRecord = {
  provider: CatalogProvider;
  revision: string;
  record: PreparedCatalog['records'][number];
};

export const CatalogRevisions = new Mongo.Collection<ActiveRevision>('catalog_active_heads');
export const CatalogRecords = new Mongo.Collection<ActiveRecord>('catalog_active_records');

if (Meteor.isServer) {
  // Pin each subscription to the published revisions. Resubscribe to refresh.
  Meteor.publish('catalog.active', function () {
    const selector = { completeness: 'complete' } as const;
    const revisions = CatalogRevisions.find(selector).fetch();
    const versions = revisions.map(({ provider, revision }) => ({ provider, revision } as const));
    if (!versions.length) {
      this.ready();
      return;
    }
    for (const { provider, revision, completeness } of revisions) {
      this.added('catalog_active_heads', revision, { provider, revision, completeness });
    }
    return CatalogRecords.find({ $or: versions });
  });
}
