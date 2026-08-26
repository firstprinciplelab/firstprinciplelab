'use strict';
import { DataQueryDefinition } from '#rawmongo/studio/index.js';
import DataStudioUser from '#models/DataStudioUser.js';
export default class ActiveDataStudioUsersQuery extends DataQueryDefinition { static id = 'active-data-studio-users'; static model = DataStudioUser; static filter = Object.freeze({ status: 'active' }); static sort = Object.freeze({ updated_at: -1 }); static limit = 100; }
