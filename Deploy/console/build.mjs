import {mkdirSync,writeFileSync} from 'node:fs'
import {resources} from '../../Tools/Insights/render.mjs'
const directory=new URL('../../dist/operator/',import.meta.url)
mkdirSync(directory,{recursive:true})
writeFileSync(new URL('resources.json',directory),JSON.stringify(resources(true)))
