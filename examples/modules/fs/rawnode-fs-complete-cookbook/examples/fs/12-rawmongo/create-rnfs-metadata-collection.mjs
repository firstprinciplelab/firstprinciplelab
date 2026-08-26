export default class CreateRnfsMetadataCollection {
  constructor(Schema) { this.Schema = Schema; }
  async up() {
    const Schema = this.Schema;
    await Schema.ensureCollection('rnfs_objects');
    await Schema.table('rnfs_objects', (collection) => {
      collection.index({ uri: 1 }, { unique: true, name: 'rnfs_objects_uri' });
      collection.index({ inodeId: 1 }, { unique: true, sparse: true, name: 'rnfs_objects_inode' });
      collection.index({ tenantId: 1, mount: 1, path: 1 }, { name: 'rnfs_objects_tenant_mount_path' });
      collection.index({ ownerId: 1, updatedAt: -1 }, { sparse: true, name: 'rnfs_objects_owner_updated' });
      collection.index({ tags: 1 }, { sparse: true, name: 'rnfs_objects_tags' });
      collection.index({ scheme: 1, mount: 1, path: 1 }, { name: 'rnfs_objects_mount_path' });
      collection.index({ status: 1, updatedAt: 1 }, { sparse: true, name: 'rnfs_objects_status_updated' });
    }, { failFast: true });
  }
  async down() { await this.Schema.drop('rnfs_objects'); }
}
