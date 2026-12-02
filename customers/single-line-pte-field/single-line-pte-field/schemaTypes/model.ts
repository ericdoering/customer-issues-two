import {defineType, defineField} from 'sanity'

export const model = defineType({
  name: 'model',
  title: 'Model',
  type: 'document',
  fields: [
    defineField({name: 'title', title: 'Title', type: 'string'}),
  ],
})