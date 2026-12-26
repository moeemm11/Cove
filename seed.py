from datetime import date
from db import save_book

today=date.today()
month=today.strftime('%Y-%m')
day=lambda n: date(today.year,today.month,min(n,today.day)).isoformat()

demo={
    'version':1,
    'fx':{'AED':1,'SGD':2.82,'EGP':0.0682,'USD':3.67},
    'accounts':[
        {'id':'demo-everyday','name':'Everyday','currency':'AED','opening':72000},
        {'id':'demo-sg','name':'Singapore savings','currency':'SGD','opening':18000},
        {'id':'demo-eg','name':'Egypt savings','currency':'EGP','opening':55000},
        {'id':'demo-card','name':'Credit card','currency':'AED','opening':-2100},
    ],
    'plans':[
        {'category':'Salary','amount':24000,'start':month,'once':False,'currency':'AED'},
        {'category':'Family','amount':-3000,'start':month,'once':False,'currency':'AED'},
        {'category':'Housing','amount':-5400,'start':month,'once':False,'currency':'AED'},
        {'category':'Everyday','amount':-3800,'start':month,'once':False,'currency':'AED'},
        {'category':'Flights','amount':-2600,'start':month,'once':True,'currency':'AED'},
    ],
    'tx':[
        {'account':'demo-everyday','date':day(1),'note':'Payroll','amount':24000,'category':'Salary'},
        {'account':'demo-everyday','date':day(1),'note':'Rent','amount':-5400,'category':'Housing'},
        {'account':'demo-everyday','date':day(1),'note':'Family support','amount':-3000,'category':'Family'},
        {'account':'demo-everyday','date':day(1),'note':'Groceries','amount':-810,'category':'Everyday'},
        {'account':'demo-card','date':day(1),'note':'Dinner','amount':-235,'category':'Everyday'},
    ],
    'goals':[],
    'settlements':[],
    'checks':[],
    'base':{},
}

personal={
    'version':1,
    'fx':{'AED':1,'SGD':2.82,'EGP':0.0682,'USD':3.67},
    'accounts':[
        {'id':'test-everyday','name':'TEST Everyday','currency':'AED','opening':8500},
        {'id':'test-cash','name':'TEST Cash','currency':'AED','opening':400},
        {'id':'test-card','name':'TEST Credit card','currency':'AED','opening':-650},
        {'id':'test-sg','name':'TEST Singapore savings','currency':'SGD','opening':2200},
    ],
    'plans':[
        {'category':'Salary','amount':18000,'start':month,'once':False,'currency':'AED'},
        {'category':'Housing','amount':-4200,'start':month,'once':False,'currency':'AED'},
        {'category':'Everyday','amount':-2500,'start':month,'once':False,'currency':'AED'},
        {'category':'Family','amount':-1500,'start':month,'once':False,'currency':'AED'},
    ],
    'tx':[
        {'account':'test-everyday','date':day(1),'note':'TEST Payroll','amount':18000,'category':'Salary'},
        {'account':'test-everyday','date':day(2),'note':'TEST Rent','amount':-4200,'category':'Housing'},
        {'account':'test-everyday','date':day(3),'note':'TEST Groceries','amount':-265,'category':'Everyday'},
        {'account':'test-cash','date':day(4),'note':'TEST Market','amount':-80,'category':'Everyday'},
        {'account':'test-card','date':day(5),'note':'TEST Dinner','amount':-145,'category':'Everyday'},
        {'account':'test-everyday','date':day(6),'note':'TEST Family support','amount':-1500,'category':'Family'},
    ],
    'goals':[],
    'settlements':[],
    'checks':[
        {'account':'test-everyday','date':today.isoformat(),'amount':20535},
    ],
    'base':{},
}

if __name__=='__main__':
    save_book('demo',demo)
    save_book('personal',personal,seed=True)
    print('Seeded demo and personal test records')
