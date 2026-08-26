'use strict';
import { DataProjectionDefinition } from '#rawmongo/studio/index.js';
export default class DataStudioOrderSummaryProjection extends DataProjectionDefinition { static id = 'data-studio-order-summary'; static source = 'data-studio-order'; static collection = 'data_studio_order_summaries'; static events = Object.freeze(['data-studio-order:created','data-studio-order:paid']); }
