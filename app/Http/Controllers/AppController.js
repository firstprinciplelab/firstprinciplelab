'use strict';


import { dotenv } from '#dotenv';
dotenv.cascadeConfigSync();

import { Product } from '#models/Product.js';


export default class AppController {
  static properties = ['mail', 'mongo', 'storage', 'fs', 'env', 'auth'];

  constructor( mail, mongo, storage, fs, env, auth) {
    this.mail = mail;
    this.mongo = mongo;
    this.storage = storage;
    this.fs = fs;
    this.env = env;
    this.auth = auth;
  }

  async appEcommerceDashboard(req, res) {
    const user = req.authUser || { name: 'Guest User' }; // Fallback if authUser is not available
    res.render('app-ecommerce-dashboard', { user });
  }

  async dashboardsCRM(req, res) {
    const user = req.authUser || { name: 'Guest User' }; // Fallback if authUser is not available
    res.render('dashboards-crm', { user });
  }

   async dashboardsAnalytics(req, res) {
    const user = req.authUser || { name: 'Guest User' }; // Fallback if authUser is not available
    res.render('dashboards-analytics', { user });
  }


   async appEcommerceProductList(req, res) {
    const user = req.authUser || { name: 'Guest User' }; // Fallback if authUser is not available
    res.render('app-ecommerce-product-list', { user });
  }

     async appEcommerceProductAdd(req, res) {
    const user = req.authUser || req.user || { name: 'Guest User' };

    // Supports both:
    //   /app-ecommerce-product-add?id=<productId>
    //   /app-ecommerce-product-add?productId=<productId>
    //
    // req.input() is intentionally used here too because it works even before
    // the Request.js direct req.query fix is deployed.
    const productId =
      req.input?.('id', null) ||
      req.input?.('productId', null) ||
      req.query?.id ||
      req.query?.productId ||
      null;

    if (productId) {
      const product = await Product.find(productId);

      if (!product) {
        return res.status(404).render('error', {
          message: 'Product not found',
        });
      }

      return res.render('app-ecommerce-product-add', {
        user,
        product: product.toJSON ? product.toJSON() : product,
        productId,
      });
    }

    return res.render('app-ecommerce-product-add', {
      user,
      product: null,
      productId: null,
    });
  }


  //  async appEcommerceProductAdd(req, res) {
  //   const user = req.authUser || { name: 'Guest User' }; // Fallback if authUser is not available

  //   const query = req.query || {};
  //   const productId = query.productId || null;


  //   // console.log('Product ID from query:', productId); // Debugging line

  //   if (productId) {
  //     // Fetch product details from the database or any other source
  //     const productDetails = await this.mongo.collection('products').findOne({ _id: productId });

  //     if (productDetails) {
  //       return res.render('app-ecommerce-product-add', { user, product: productDetails });
  //     } else {
  //       // Handle case where product is not found
  //       return res.status(404).render('error', { message: 'Product not found' });
  //     } 
  //   }
  //   console.log('Product ID from query:', req.query.id); // Debugging line

 

  //   res.render('app-ecommerce-product-add', { user });
  // }


   async appEcommerceCategoryList(req, res) {
    const user = req.authUser || { name: 'Guest User' }; // Fallback if authUser is not available
    res.render('app-ecommerce-category-list', { user });
  }



   async appEcommerceOrderList(req, res) {
    const user = req.authUser || { name: 'Guest User' }; // Fallback if authUser is not available
    res.render('app-ecommerce-order-list', { user });
  }

   async appEcommerceOrderDetails(req, res) {
    const user = req.authUser || { name: 'Guest User' }; // Fallback if authUser is not available
    res.render('app-ecommerce-order-details', { user });
  }
   async appEcommerceCustomerAll(req, res) {
    const user = req.authUser || { name: 'Guest User' }; // Fallback if authUser is not available
    res.render('app-ecommerce-customer-all', { user });
  }
   async appDcommerceCustomerDetailsOverview(req, res) {
    const user = req.authUser || { name: 'Guest User' }; // Fallback if authUser is not available
    res.render('app-ecommerce-customer-details-overview', { user });
  }
   async appEcommerceCustomerDetailsSecurity(req, res) {
    const user = req.authUser || { name: 'Guest User' }; // Fallback if authUser is not available
    res.render('app-ecommerce-customer-details-security', { user });
  }


    async dashboardsCRM(req, res) {
    const user = req.authUser || { name: 'Guest User' }; // Fallback if authUser is not available
    res.render('dashboards-crm', { user });
  }

  async dashboardsAnalytics(req, res) {
    const user = req.authUser || { name: 'Guest User' }; // Fallback if authUser is not available
    res.render('dashboards-analytics', { user });
  }
   async appLogisticsDashboard(req, res) {
    const user = req.authUser || { name: 'Guest User' }; // Fallback if authUser is not available
    res.render('app-logistics-dashboard', { user });
  }

}